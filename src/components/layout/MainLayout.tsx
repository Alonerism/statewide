import { ReactNode } from 'react';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';

interface MainLayoutProps {
  children: ReactNode;
}

export function MainLayout({ children }: MainLayoutProps) {
  return (
    <div className="min-h-screen bg-background blueprint-grid">
      <Sidebar />
      <TopBar />
      
      {/* Main Content */}
      <main className="ml-64 pt-24 min-h-screen">
        <div className="p-6">
          {children}
        </div>
      </main>
    </div>
  );
}
