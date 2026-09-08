import * as React from "react"
import { NavMain } from "@/components/nav-main"
import { AppLauncher } from "@/components/app-launcher"
import {
  Sidebar,
  SidebarContent,
  SidebarHeader,
  SidebarRail,
} from "@/components/ui/sidebar"
import { type LucideIcon } from "lucide-react"
import { detectAppFromURL } from "@/utils/app-detection"


export type AppConfiguration = {
  name: string
  key?: string  // Optional: The snake_case app identifier used in URLs (e.g., "agent_studio")
  logo: React.ElementType
  url: string
  navItems: {
    title: string
    url: string
    icon: LucideIcon
    isActive?: boolean
  }[]
}

export type BaseAppSidebarProps = React.ComponentProps<typeof Sidebar> & {
  appConfigurations?: AppConfiguration[]
  appLauncherItems?: React.ComponentProps<typeof AppLauncher>["items"]
  navMainItems?: React.ComponentProps<typeof NavMain>["items"]
}


export function BaseAppSidebar({
  appConfigurations = [],
  appLauncherItems = [],
  navMainItems = [],
  ...props
}: BaseAppSidebarProps) {
  const initialApp = React.useMemo(() => {
    if (typeof window !== 'undefined' && appConfigurations.length > 0) {
      return detectAppFromURL(window.location.pathname, appConfigurations)
    }
    return appConfigurations[0]?.name || ""
  }, [appConfigurations])

  const [selectedAppName, setSelectedAppName] = React.useState<string>(initialApp)

  const useConfigurationDriven = appConfigurations.length > 0

  const launcherItems = useConfigurationDriven
    ? appConfigurations.map(config => ({
        name: config.name,
        logo: config.logo,
        href: config.url
      }))
    : appLauncherItems

  const currentNavItems = useConfigurationDriven
    ? appConfigurations.find(config => config.name === selectedAppName)?.navItems || []
    : navMainItems

  const handleAppChange = (appName: string) => {
    setSelectedAppName(appName)
  }

  return (
    <Sidebar className="border-r-0 mt-[53px] pb-[53px]" {...props}>
      <SidebarHeader>
        <AppLauncher 
          items={launcherItems} 
          onAppChange={useConfigurationDriven ? handleAppChange : undefined}
          initialApp={selectedAppName}
        />
        <NavMain items={currentNavItems} />
      </SidebarHeader>
      <SidebarContent>
      </SidebarContent>
      <SidebarRail />
    </Sidebar>
  )
}
