import React from 'react';

interface AdminAuthGateProps {
  children: React.ReactNode;
}

/**
 * Auth boundary for /admin.
 * Open in local v1 preview; swap this component to enforce a PIN or
 * Cloudflare Access JWT verification when deploying to production.
 */
export const AdminAuthGate: React.FC<AdminAuthGateProps> = ({ children }) => {
  return <>{children}</>;
};
