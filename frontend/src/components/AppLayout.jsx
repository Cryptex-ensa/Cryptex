import Sidebar from './Sidebar'
import AppTopbar from './AppTopbar'
import { useSidebar } from '../hooks/useSidebar'

export default function AppLayout({ children }) {
  const { collapsed, toggleCollapsed, mobileOpen, openMobile, closeMobile } = useSidebar()

  return (
    <div className="min-h-screen flex bg-base-200 text-base-content">
      <Sidebar
        collapsed={collapsed}
        onToggleCollapsed={toggleCollapsed}
        mobileOpen={mobileOpen}
        onCloseMobile={closeMobile}
      />
      <div className="flex-1 min-w-0 flex flex-col">
        <AppTopbar mobileOpen={mobileOpen} onOpenMobile={openMobile} />
        <main className="flex-1 px-4 sm:px-10 py-8 md:py-10">{children}</main>
      </div>
    </div>
  )
}
