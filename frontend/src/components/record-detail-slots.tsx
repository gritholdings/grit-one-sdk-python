import type { ReactNode } from "react"
import { useRecordDetail } from "@/components/record-detail-context"

interface DetailSectionProps {
  title?: string
  children: ReactNode
}

export function DetailSection({ title, children }: DetailSectionProps) {
  return (
    <div className="bg-white shadow sm:rounded-lg mb-6">
      {title && (
        <div className="px-4 py-5 sm:px-6">
          <h3 className="text-lg font-medium leading-6 text-gray-900">{title}</h3>
        </div>
      )}
      <div className={title ? "border-t border-gray-200" : ""}>
        <dl className="divide-y divide-gray-200 px-4 sm:px-6">{children}</dl>
      </div>
    </div>
  )
}

interface DetailFieldProps {
  name: string
  editable?: boolean
}

export function DetailField({ name, editable = false }: DetailFieldProps) {
  const { renderField } = useRecordDetail()
  return <>{renderField(name, { editable })}</>
}

interface DetailGridProps {
  cols?: 1 | 2 | 3
  children: ReactNode
}

export function DetailGrid({ cols = 2, children }: DetailGridProps) {
  const colClass =
    cols === 3 ? "sm:grid-cols-3" : cols === 1 ? "sm:grid-cols-1" : "sm:grid-cols-2"
  return <div className={`grid grid-cols-1 ${colClass} sm:gap-x-8`}>{children}</div>
}

interface DetailValueProps {
  label: string
  children: ReactNode
}

export function DetailValue({ label, children }: DetailValueProps) {
  return (
    <div className="py-3 sm:grid sm:grid-cols-3 sm:gap-4 sm:py-4">
      <dt className="text-sm font-medium text-gray-500 sm:pt-1.5">{label}</dt>
      <dd className="mt-1 text-sm text-gray-900 sm:col-span-2 sm:mt-0">{children}</dd>
    </div>
  )
}

interface DetailRelatedTableProps {
  inline: string
  fields?: string[]
  title?: string
}

export function DetailRelatedTable({ inline, fields, title }: DetailRelatedTableProps) {
  const { renderInline } = useRecordDetail()
  return <>{renderInline(inline, { fields, title })}</>
}

interface DetailTaskTimelineProps {
  inline: string
  title?: string
}

export function DetailTaskTimeline({ inline, title }: DetailTaskTimelineProps) {
  const { renderTaskTimeline } = useRecordDetail()
  return <>{renderTaskTimeline(inline, { title })}</>
}
