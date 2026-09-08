import type { ComponentType } from 'react'
import FileUploadButton from './file-upload-button'

export interface ActionComponentProps {
  label?: string
  props?: Record<string, any>
  onSuccess?: () => void
  onError?: (error: Error) => void
}

const FileUploadButtonWrapper: ComponentType<ActionComponentProps> = (props) => {
  return FileUploadButton({
    ...props,
    onError: props.onError ? (errorMessage: string) => props.onError!(new Error(errorMessage)) : undefined
  })
}

const componentRegistry: Record<string, ComponentType<ActionComponentProps>> = {
  FileUploadButton: FileUploadButtonWrapper,
}

export function getActionComponent(componentName: string): ComponentType<ActionComponentProps> | null {
  return componentRegistry[componentName] || null
}

export function registerActionComponent(
  name: string, 
  component: ComponentType<ActionComponentProps>
): void {
  componentRegistry[name] = component
}

export const ActionComponentRegistry = componentRegistry