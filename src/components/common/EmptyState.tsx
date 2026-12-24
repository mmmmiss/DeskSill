import React from 'react';

interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({ icon, title, description, action }) => (
  <div className="flex flex-col items-center justify-center text-center py-12 px-6">
    <div className="w-12 h-12 rounded-2xl bg-elevated text-txt-muted flex items-center justify-center mb-3">
      {icon}
    </div>
    <p className="text-sm font-medium text-txt">{title}</p>
    {description && <p className="text-xs text-txt-muted mt-1 max-w-xs">{description}</p>}
    {action && <div className="mt-4">{action}</div>}
  </div>
);
