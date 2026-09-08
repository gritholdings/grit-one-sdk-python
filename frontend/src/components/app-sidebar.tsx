import { BaseAppSidebar } from "@/components/base-app-sidebar"
import * as Icons from "lucide-react"

interface AppSidebarProps {
  appConfigurations?: string | Record<string, any> | any[]
  [key: string]: any
}

function toPascalCase(str: string): string {
  return str
    .split('_')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join('')
}

function toCamelCase(str: string): string {
  const parts = str.split('_')
  return parts[0] + parts.slice(1).map(word =>
    word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
  ).join('')
}

function transformAppSettings(settings: any): any[] {
  if (!settings || !settings.APPS) {
    return []
  }

  const apps = settings.APPS
  const models = settings.MODELS || {}
  const tabs = settings.TABS || {}

  const appEntries: [string, any][] = Array.isArray(apps)
    ? apps.map((app: any, idx: number) => [`app_${idx}`, app] as [string, any])
    : Object.entries(apps)

  return appEntries.map(([appKey, appConfig]: [string, any]) => {
    const navItems = (appConfig.tabs || []).map((tabKey: string) => {
      const camelKey = toCamelCase(tabKey)

      const modelConfig = models[camelKey]
      const tabConfig = tabs[camelKey]

      if (modelConfig) {
        const modelName = toPascalCase(tabKey)
        const title = modelConfig.pluralLabel || modelConfig.label || modelName
        const url = appConfig.tabUrls?.[camelKey] || modelConfig.url || `/m/${modelName}/list`
        return {
          title,
          url,
          icon: (Icons as any)[modelConfig.icon] || Icons.FileText
        }
      } else if (tabConfig) {
        return {
          title: tabConfig.label || tabKey,
          url: tabConfig.url || (tabConfig.urlName ? `/${tabConfig.urlName}` : `/${tabKey}`),
          icon: (Icons as any)[tabConfig.icon] || Icons.Wrench
        }
      } else {
        const pascalKey = toPascalCase(tabKey)
        return {
          title: pascalKey.replace(/([A-Z])/g, ' $1').trim(),
          url: `/${pascalKey}`,
          icon: Icons.FileText
        }
      }
    })

    const mainUrl = navItems.length > 0 ? navItems[0].url : `/${appKey}`

    return {
      name: appConfig.label || appKey,
      key: appKey,  // Store the original snake_case key for URL matching
      logo: (Icons as any)[appConfig.icon] || Icons.FileText,
      url: mainUrl,
      navItems
    }
  })
}

export function AppSidebar({
  appConfigurations = [],
  ...props
}: AppSidebarProps) {
  let rawSettings: any = null

  if (typeof appConfigurations === 'string') {
    try {
      rawSettings = JSON.parse(appConfigurations)
    } catch (e) {
      console.error('Failed to parse appConfigurations:', e)
      rawSettings = null
    }
  } else if (appConfigurations && typeof appConfigurations === 'object') {
    rawSettings = appConfigurations
  }

  const configs = rawSettings ? transformAppSettings(rawSettings) : []
    
  return (
    <BaseAppSidebar
      appConfigurations={configs}
      {...props}
    />
  )
}