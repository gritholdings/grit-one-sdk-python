import { type AppConfiguration } from "@/components/base-app-sidebar"

function normalizeURL(url: string): string {
  return url.replace(/\/$/, '')
}

function snakeToCamel(str: string): string {
  const components = str.split('_')
  return components[0] + components.slice(1).map(x => x.charAt(0).toUpperCase() + x.slice(1).toLowerCase()).join('')
}

export function detectAppFromURL(
  pathname: string,
  appConfigurations: AppConfiguration[]
): string {
  if (!appConfigurations || appConfigurations.length === 0) {
    return ""
  }

  const normalizedPathname = normalizeURL(pathname)

  const appPrefixMatch = normalizedPathname.match(/^\/app\/([^/]+)/)
  if (appPrefixMatch) {
    const appNameFromUrl = appPrefixMatch[1]  // e.g., "agent_studio" (snake_case from URL)
    const appNameCamelCase = snakeToCamel(appNameFromUrl)  // Convert to "agentStudio" to match backend keys

    const matchedApp = appConfigurations.find(
      app => (app.key && app.key.toLowerCase() === appNameCamelCase.toLowerCase()) ||
             app.name.toLowerCase() === appNameFromUrl.toLowerCase()
    )

    if (matchedApp) {
      return matchedApp.name
    }
  }

  for (const app of appConfigurations) {
    if (normalizedPathname === normalizeURL(app.url)) {
      return app.name
    }

    if (app.navItems?.some(item => normalizedPathname === normalizeURL(item.url))) {
      return app.name
    }
  }

  for (const app of appConfigurations) {
    const navModels = app.navItems
      ?.map(item => {
        let match = item.url.match(/^\/app\/[^/]+\/m\/(\w+)\//)
        if (!match) {
          match = item.url.match(/^\/m\/(\w+)\//)
        }
        return match ? match[1] : null
      })
      .filter((model): model is string => model !== null) || []

    if (navModels.length > 0) {
      const modelsPattern = navModels.join("|")
      const legacyRegex = new RegExp(`^/(m|r)/(${modelsPattern})(/|$)`)

      if (pathname.match(legacyRegex)) {
        return app.name
      }
    }
  }

  if (pathname.startsWith("/tools")) {
    return "Classroom"
  }

  return appConfigurations[0]?.name || ""
}