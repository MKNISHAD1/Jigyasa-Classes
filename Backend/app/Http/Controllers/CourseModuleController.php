<?php

namespace App\Http\Controllers;

use App\Models\CourseModule;
use App\Models\Lesson;
use App\Models\User;
use App\Models\Course;
use App\Helpers\ActivityLogger;

use App\Traits\HasTranslations;

use Illuminate\Http\Request;

use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Support\Facades\Auth;

class CourseModuleController extends Controller
{
    use HasTranslations;

    // Helper for General Name Check
    private function isGeneralModule($title)
    {
        return strtolower(trim($title)) === 'general';
    }

    // List Module  
    public function listModules($courseId)
    {
        
        $modules = CourseModule::with('lessons')
            ->where('course_id', $courseId)
            ->orderBy('order')
            ->get();



        return response()->json([
            'status' => true,
            'modules' => $modules->map(function ($module) {
                return [
                    'id' => $module->id,

                    'title' => [
                        'en' => $module->title,
                        'hi' => $module->translateField('title', 'hi')
                            ?? $module->title,
                    ],

                    'order' => $module->order,

                    'lessons_count' => $module->lessons->count(),
                ];
            }),
        ]);
    }

    // Create Module
    public function createModule(Request $request)
    {
        $user = Auth::user();

        $validated = $request->validate([
            'course_id' => 'required|exists:courses,id',
            'title_en'  => 'required|string|max:255',
            'title_hi'  => 'nullable|string|max:255',
            'order'     => 'nullable|integer|min:0',
        ]);

        $course = Course::findOrFail($request->course_id);

        // Normalize title
        $normalizedTitle = preg_replace(
            '/\s+/',
            ' ',
            strtolower(trim($request->title_en))
        );

        // Prevent duplicate module names in same course
        $exists = CourseModule::where(
            'course_id',
            $course->id
        )
        ->get()
        ->contains(function ($module) use ($normalizedTitle) {

            $existingTitle = preg_replace(
                '/\s+/',
                ' ',
                strtolower(trim($module->title))
            );

            return $existingTitle === $normalizedTitle;
        });

        if ($exists) {
            return response()->json([
                'status' => false,
                'message' => 'A module with this name already exists in this course.'
            ], 422);
        }


        // Prevent creating of General module
        if ($this->isGeneralModule($request->title_en)){
            return response()->json([
                'status' => false,
                'message' => 'General module is created automatically and cannot be created manually.'
            ], 422);
        }

        // Auto Assign Order
        $lastOrder = CourseModule::where(
            'course_id',
            $course->id
        )->max('order') ?? 0;

        $order = $lastOrder + 1;

        // Module create

        $module = CourseModule::create([
            'course_id' => $course->id,
            'title'     => $request->title_en,
            'order'     => $order,
        ]);

        // Manual Hindi
        $module->saveTranslation('title','hi',$request->title_hi);

        // Auto translate
        if (!$request->title_hi) 
            {
                $module->translateFields(['title'],'hi');
            }

        /*
        |--------------------------------------------------------------------------
        | ACTIVITY LOG — COURSE MODULE CONTROLLER
        |--------------------------------------------------------------------------
        */

        ActivityLogger::log('Created_Module', null, [
            'entity_type' => 'module',
            'entity_id' => $module->id,
            'entity_title' => $module->title,
            'course_id' => $module->course_id,
        ]);

        return response()->json([
            'status' => true,
            'message' => 'Module created successfully',
            'module' => [
                'id' => $module->id,
                'title' => [
                    'en' => $module->title,
                    'hi' => $module->translateField('title', 'hi') ?? $module->title,
                ],
                'order' => $module->order,
            ]
        ], 201);
    }

    // Update Module
    public function updateModule(Request $request, $id)
    {
        $module = CourseModule::with('translations')
            ->findOrFail($id);

        $validated = $request->validate([
            'title_en' => 'sometimes|string|max:255',
            'title_hi' => 'nullable|string|max:255',
            'order'    => 'nullable|integer|min:0',
        ]);

        // Normalise title and prevent duplicate 
        
        if ($request->filled('title_en')) {

            $normalizedTitle = preg_replace(
                '/\s+/',
                ' ',
                strtolower(trim($request->title_en))
            );

            $exists = CourseModule::where(
                'course_id',
                $module->course_id
            )
            ->where(
                'id',
                '!=',
                $module->id
            )
            ->get()
            ->contains(function ($module) use ($normalizedTitle) {

                $existingTitle = preg_replace(
                    '/\s+/',
                    ' ',
                    strtolower(trim($module->title))
                );

                return $existingTitle === $normalizedTitle;
            });

            if ($exists) {
                return response()->json([
                    'status' => false,
                    'message' => 'A module with this name already exists in this course.'
                ], 422);
            }
        }


        //General module cannot be renamed
        if (
            $this->isGeneralModule($module->title) &&
            $request->filled('title_en') &&
            !$this->isGeneralModule($request->title_en)
        ) {
            return response()->json([
                'status' => false,
                'message' => 'General module cannot be renamed.'
            ], 422);
        }

        //module cannot be renamed to General

        if (
            $request->filled('title_en') &&
            $this->isGeneralModule($request->title_en) &&
            !$this->isGeneralModule($module->title)
        ) {
            return response()->json([
                'status' => false,
                'message' => 'A module cannot be renamed to General.'
            ], 422);
        }


        $oldTitleEn = $module->title;

        $translationHi = $module->translations()
            ->where('locale', 'hi')
            ->first();

        $oldTitleHi = $translationHi?->title ?? null;

        $newTitleEn = $request->title_en;
        $newTitleHi = $request->title_hi;

        $titleEnChanged =
            $request->has('title_en') &&
            $newTitleEn !== $oldTitleEn;

        $titleHiManuallyChanged =
            $request->has('title_hi') &&
            $newTitleHi !== null &&
            $newTitleHi !== '' &&
            $newTitleHi !== $oldTitleHi;

        if ($titleHiManuallyChanged) {
            $module->saveTranslation(
                'title',
                'hi',
                $newTitleHi
            );
        }

        $module->update([
            'title' => $request->title_en ?? $module->title,
            'order' => $request->order ?? $module->order,
        ]);

        $updatedFields = array_keys($module->getChanges());
        $updatedFields = array_intersect($updatedFields, [
            'title',
            'order',
        ]);

        if ($titleEnChanged && !$titleHiManuallyChanged) {

            $translationHi = $module->translations()
                ->firstOrCreate([
                    'locale' => 'hi'
                ]);

            $translationHi->title = null;
            $translationHi->save();

            $module->translateFields(
                ['title'],
                'hi'
            );
        }

        /*
        |--------------------------------------------------------------------------
        | ACTIVITY LOG — COURSE MODULE CONTROLLER
        |--------------------------------------------------------------------------
        | Include main model changes and Hindi translation changes.
        */

        if ($titleHiManuallyChanged || ($titleEnChanged && !$titleHiManuallyChanged)) {
            $updatedFields[] = 'title_hi';
        }

        if (!empty($updatedFields)) {
            ActivityLogger::log('Updated_Module', null, [
                'entity_type' => 'module',
                'entity_id' => $module->id,
                'entity_title' => $module->title,
                'course_id' => $module->course_id,
                'updated_fields' => array_values(array_unique($updatedFields)),
            ]);
        }

        return response()->json([
            'status' => true,
            'message' => 'Module updated successfully',
            'module' => $module
        ]);
    }

    // Delete Module
    public function deleteModule($id)
    {
        $module = CourseModule::findOrFail($id);

        // Prevent deleting General
        if ($this->isGeneralModule($module->title)) {
            return response()->json([
                'status' => false,
                'message' => 'General module cannot be deleted'
            ], 422);
        }

        $generalModule = CourseModule::firstOrCreate([
            'course_id' => $module->course_id,
            'title' => 'General'
        ], [
            'order' => 0
        ]);

        // Move lessons into General
        Lesson::where(
            'module_id',
            $module->id
        )->update([
            'module_id' => $generalModule->id
        ]);

        $module->delete();

        // Activity Log
        ActivityLogger::log('Deleted_Module', null, [
            'entity_type' => 'module',
            'entity_id' => $module->id,
            'entity_title' => $module->title,
            'course_id' => $module->course_id,
        ]);

        return response()->json([
            'status' => true,
            'message' => 'Module deleted successfully'
        ]);
    }

    // Trashed Module 
    public function trashedModules()
    {
        $modules = CourseModule::onlyTrashed()
            ->with('lessons')
            ->get();

        return response()->json([
            'status' => true,
            'modules' => $modules
        ]);
    }

    // Restore Module 
    public function restoreModule($id)
    {
        $module = CourseModule::onlyTrashed()
            ->find($id);

        if (!$module) {
            return response()->json([
                'status' => false,
                'message' => 'Module not found'
            ], 404);
        }

        $module->restore();

        //Activity Log
        ActivityLogger::log('Restored_Module', null, [
            'entity_type' => 'module',
            'entity_id' => $module->id,
            'entity_title' => $module->title,
            'course_id' => $module->course_id,
        ]);

        return response()->json([
            'status' => true,
            'message' => 'Module restored successfully',
            'module' => $module
        ]);
    }

    // Permanently delete
    public function forceDeleteModule($id)
    {
        $module = CourseModule::onlyTrashed()
            ->find($id);

        if (!$module) {
            return response()->json([
                'status' => false,
                'message' => 'Module not found'
            ], 404);
        }

        // Prevent deleting General forever
        if ($this->isGeneralModule($module->title)) {
            return response()->json([
                'status' => false,
                'message' => 'General module cannot be permanently deleted'
            ], 422);
        }

        $module->forceDelete();

        // Activity Log
        ActivityLogger::log('Force_Deleted_Module', null, [
            'entity_type' => 'module',
            'entity_id' => $module->id,
            'entity_title' => $module->title,
            'course_id' => $module->course_id,
        ]);

        return response()->json([
            'status' => true,
            'message' => 'Module permanently deleted'
        ]);
    }

    // Adding lessons in module
    public function assignLessons(Request $request, $moduleId)
    {
        $module = CourseModule::findOrFail($moduleId);

        $request->validate([
            'lesson_ids'   => 'required|array',
            'lesson_ids.*' => 'exists:lessons,id',
        ]);

        $updatedCount = Lesson::whereIn('id', $request->lesson_ids)
            ->where('course_id', $module->course_id)
            ->where('module_id', '!=', $moduleId)
            ->update([
                'module_id' => $moduleId,
            ]);

        // Activity Log
        if ($updatedCount > 0) {
            ActivityLogger::log('Assigned_Lessons_To_Module', null, [
                'entity_type' => 'module',
                'entity_id' => $module->id,
                'entity_title' => $module->title,
                'course_id' => $module->course_id,
                'updated_lessons_count' => $updatedCount,
            ]);
        }

        return response()->json([
            'status' => true,
            'message' => 'Lessons assigned successfully'
        ]);
    }

    // Removing Lessons from Module
    public function removeLessons(Request $request,$id)
    {
        $module = CourseModule::findOrFail($id);

        $validated = $request->validate([
            'lesson_ids' => 'required|array|min:1',
            'lesson_ids.*' => 'exists:lessons,id',
        ]);

        // Find General module for same course
        $generalModule = CourseModule::firstOrCreate(
            [
                'course_id' => $module->course_id,
                'title' => 'General',
            ],
            [
                'order' => 0,
            ]
        );

        $updatedCount = Lesson::whereIn('id', $request->lesson_ids)
            ->where('module_id', $module->id)
            ->where('course_id', $module->course_id)
            ->update([
                'module_id' => $generalModule->id,
            ]);

        // Activity Log
        if ($updatedCount > 0) {
            ActivityLogger::log('Removed_Lessons_From_Module', null, [
                'entity_type' => 'module',
                'entity_id' => $module->id,
                'entity_title' => $module->title,
                'course_id' => $module->course_id,
                'updated_lessons_count' => $updatedCount,
            ]);
        }

        return response()->json([
            'status' => true,
            'message' => 'Lessons removed successfully'
        ]);
    }

    // Bulk Soft delete of module
    public function bulkDeleteModules(Request $request)
    {
        $validated = $request->validate([
            'module_ids' => 'required|array|min:1',
            'module_ids.*' => 'exists:course_modules,id',
        ]);

        $modules = CourseModule::whereIn(
            'id',
            $request->module_ids
        )->get();

        foreach ($modules as $module) {

            if ($this->isGeneralModule($module->title)) {
                return response()->json([
                    'status' => false,
                    'message' => 'General module cannot be deleted.'
                ], 422);
            }

            $generalModule = CourseModule::firstOrCreate(
                [
                    'course_id' => $module->course_id,
                    'title' => 'General'
                ],
                [
                    'order' => 0
                ]
            );

            Lesson::where('module_id', $module->id)
                ->update([
                    'module_id' => $generalModule->id
                ]);

            $module->delete();

            // Activity Log
            ActivityLogger::log('Deleted_Module', null, [
                'entity_type' => 'module',
                'entity_id' => $module->id,
                'entity_title' => $module->title,
                'course_id' => $module->course_id,
                'bulk_action' => true,
            ]);
        }


        return response()->json([
            'status' => true,
            'message' => 'Modules deleted successfully'
        ]);
    }

    // Bulk restore of Module
    public function bulkRestoreModules(Request $request)
    {
        $validated = $request->validate([
            'module_ids' => 'required|array|min:1',
        ]);

        $modules = CourseModule::onlyTrashed()
            ->whereIn('id', $request->module_ids)
            ->get();

        foreach ($modules as $module) {
            $module->restore();

            // Activity Log
            ActivityLogger::log('Restored_Module', null, [
                'entity_type' => 'module',
                'entity_id' => $module->id,
                'entity_title' => $module->title,
                'course_id' => $module->course_id,
                'bulk_action' => true,
            ]);
        }

        return response()->json([
            'status' => true,
            'message' => 'Modules restored successfully'
        ]);
    }

    ///bulk force delete of modules
    public function bulkForceDeleteModules(Request $request)
    {
        $validated = $request->validate([
            'module_ids' => 'required|array|min:1',
        ]);
                
        $modules = CourseModule::onlyTrashed()
            ->whereIn(
                'id',
                $request->module_ids
            )
            ->get();

        foreach ($modules as $module) {

            if ($this->isGeneralModule($module->title)) {
                return response()->json([
                    'status' => false,
                    'message' => 'General module cannot be permanently deleted.'
                ], 422);
            }

            $module->forceDelete();

            // Activity Log
            ActivityLogger::log('Force_Deleted_Module', null, [
                'entity_type' => 'module',
                'entity_id' => $module->id,
                'entity_title' => $module->title,
                'course_id' => $module->course_id,
                'bulk_action' => true,
            ]);
        }

        return response()->json([
            'status' => true,
            'message' => 'Modules permanently deleted'
        ]);
    }

    // reorder for modules
    public function reorderModules(Request $request,$courseId)
    {
    
        $validated = $request->validate([
            'orders' => 'required|array',
            'orders.*.id' => 'required|exists:course_modules,id',
            'orders.*.order' => 'required|integer|min:1',
        ]);

        $changedCount = 0;

        foreach ($validated['orders'] as $item) {

            $changedCount += CourseModule::where('id', $item['id'])
                ->where('course_id', $courseId)
                ->update([
                    'order' => $item['order'],
                ]);
        }

        //  Activity Log
        if ($changedCount > 0) {
            ActivityLogger::log('Reordered_Modules', null, [
                'entity_type' => 'course',
                'entity_id' => (int) $courseId,
                'entity_title' => "Course #{$courseId}",
                'course_id' => (int) $courseId,
                'updated_modules_count' => $changedCount,
            ]);
        }

        return response()->json([
            'status' => true,
            'message' => 'Modules reordered successfully'
        ]);
    }

    // get lessons inside module list 
    public function getModuleLessons($courseId, $moduleId)
    {
        $lessons = Lesson::where('course_id', $courseId)
            ->where('module_id', $moduleId)
            ->orderBy('order')
            ->get();

        return response()->json([
            'status' => true,
            'lessons' => $lessons->map(function ($lesson) {
                return [
                    'id' => $lesson->id,

                    'title' => [
                        'en' => $lesson->title,
                        'hi' => $lesson->translateField('title', 'hi')
                            ?? $lesson->title,
                    ],

                    'order' => $lesson->order,

                    'is_free_preview' => $lesson->is_free_preview,
                ];
            }),
        ]);
    }
    
    // Reorder lessons inside module
    public function reorderModuleLessons(Request $request,$courseId,$moduleId)
    {
        $validated = $request->validate([
            'orders' => 'required|array',
            'orders.*.id' => 'required|exists:lessons,id',
            'orders.*.order' => 'required|integer|min:1',
        ]);

        $changedCount = 0;

        foreach ($validated['orders'] as $item) {

            Lesson::where(
                'id',
                $item['id']
            )
            ->where(
                'course_id',
                $courseId
            )
            ->where(
                'module_id',
                $moduleId
            )
            ->update([
                'order' => $item['order']
            ]);
        }

        // Activity Log
        if ($changedCount > 0) {
            ActivityLogger::log('Reordered_Module_Lessons', null, [
                'entity_type' => 'module',
                'entity_id' => (int) $moduleId,
                'entity_title' => "Module #{$moduleId}",
                'course_id' => (int) $courseId,
                'updated_lessons_count' => $changedCount,
            ]);
        }

        return response()->json([
            'status' => true,
            'message' => 'Lessons reordered successfully'
        ]);
    }

}
