import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

async function loadComponent(componentName: string) {
  const components = {
    ...import.meta.glob('../app_frontend/src/**/*.tsx', { eager: true }),
    ...import.meta.glob(['./components/**/*.tsx', '!./components/docs-platform/main.tsx'], { eager: true }),
    ...import.meta.glob('./chat/**/*.tsx', { eager: true }),
    ...import.meta.glob('./assistant/**/*.tsx', { eager: true })
  }
  
  const kebabName = componentName
    .replace(/([a-z])([A-Z])/g, '$1-$2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1-$2')
    .toLowerCase()
  
  for (const [path, module] of Object.entries(components)) {
    const fileName = path.split('/').pop()?.replace('.tsx', '') || ''
    
    if (fileName === componentName || 
        fileName === kebabName || 
        fileName === componentName.toLowerCase()) {
      try {
        const mod = module as any
        const component = mod[componentName] || mod.default || mod['default']
        if (component) {
          return component
        }
      } catch (error) {
        console.error(`Error loading component ${componentName} from ${path}:`, error)
      }
    }
  }
  
  console.error(`Component ${componentName} not found in any location`)
  return null
}

const mountedComponents = new WeakSet<Element>()

async function mountComponents() {
  const componentElements = document.querySelectorAll('[data-react-component]')
  
  for (const element of componentElements) {
    if (mountedComponents.has(element)) {
      continue
    }
    
    const componentName = element.getAttribute('data-react-component')
    
    if (!componentName) {
      console.warn('No component name specified in data-react-component')
      continue
    }
    
    const Component = await loadComponent(componentName)
    
    if (!Component) {
      console.warn(`Component ${componentName} could not be loaded`)
      continue
    }
    
    const props: Record<string, any> = {}
    Array.from(element.attributes).forEach((attr) => {
      if (attr.name.startsWith('data-prop-')) {
        const propName = attr.name.replace('data-prop-', '').replace(/-([a-z])/g, (g) => g[1].toUpperCase())
        
        if (attr.name === 'data-prop-data-source') {
          const scriptElement = document.getElementById(attr.value)
          if (scriptElement) {
            try {
              props['data'] = JSON.parse(scriptElement.textContent || '{}')
            } catch (e) {
              console.error(`Failed to parse data from script element with id "${attr.value}":`, e)
              props['data'] = {}
            }
          } else {
            console.warn(`Script element with id "${attr.value}" not found`)
            props['data'] = {}
          }
        } else {
          try {
            props[propName] = JSON.parse(attr.value)
          } catch {
            props[propName] = attr.value
          }
        }
      }
    })
    
    mountedComponents.add(element)
    
    const root = createRoot(element as HTMLElement)
    root.render(
      <StrictMode>
        <Component {...props} />
      </StrictMode>
    )
  }
}

declare global {
  interface Window {
    mountReactComponents: () => void
  }
}

window.mountReactComponents = mountComponents

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mountComponents)
} else {
  mountComponents()
}

const rootElement = document.getElementById('root')
if (rootElement) {
  createRoot(rootElement).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}