import React, { useContext, useEffect } from "react";
import { AuthContext } from "../backend/context/Auth";
import { Navigate, useLocation } from "react-router-dom";
import { AUTH_ROUTES } from "../../constants/nevigation/routes";
import { toast } from "react-toastify";

const RequireAuth = ({ children, allowedRoles }) => {
  const { user, hasAnyRole, loading, twoFactorRequired } = useContext(AuthContext);
  const location = useLocation();

  if (loading) {
    return (
      <div className="d-flex justify-content-center align-items-center vh-100">
        <div className="spinner-border text-success" role="status">
          <span className="visually-hidden">Loading...</span>
        </div>
      </div>
    );
  }

    // If user needs 2FA
  if (twoFactorRequired) {
    return <Navigate to={AUTH_ROUTES.TWO_FACTOR} state={{ from: location }} replace />;
  }
  useEffect(() => {
    if (!user) {
      // Adding a custom 'toastId' prevents duplicate toasts in React Strict Mode
      toast.error("Please log in to continue.",{ toastId: "auth-redirect" });
    }
  }, [user]);

  if (!user) {
    return <Navigate to={AUTH_ROUTES.LOGIN} state={{ from: location }} replace />;
  }

  if (allowedRoles?.length && !hasAnyRole(allowedRoles)) {
    return <Navigate to={AUTH_ROUTES.UNAUTHORIZED} replace />;
  }

  return children;
};

export default RequireAuth;
