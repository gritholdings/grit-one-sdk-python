import { createContext, useContext } from "react"
import type { ReactNode } from "react"

export interface RecordDetailContextValue {
  record: Record<string, unknown>
  isEditing: boolean
  renderField: (field: string, options?: { editable?: boolean }) => ReactNode
  renderInline: (
    modelName: string,
    options?: { fields?: string[]; title?: string }
  ) => ReactNode
  renderTaskTimeline: (
    modelName: string,
    options?: { title?: string }
  ) => ReactNode
}

export const RecordDetailContext = createContext<RecordDetailContextValue | null>(null)

export function useRecordDetail(): RecordDetailContextValue {
  const context = useContext(RecordDetailContext)
  if (!context) {
    throw new Error(
      "useRecordDetail must be used within a <RecordDetail>. " +
      "Wrap your detail_component's slot components in <RecordDetail>."
    )
  }
  return context
}
