import { AppSidebar } from "@/components/app-sidebar"
import { NavActions } from "@/components/nav-actions"
import { CreateRecordDialog } from "@/components/create-record-dialog"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
} from "@/components/ui/breadcrumb"
import { Separator } from "@/components/ui/separator"
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Alert, AlertDescription } from "@/components/ui/alert"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useState, useEffect, useRef } from "react"
import { Pencil, Save, X, Edit, Plus } from "lucide-react"
import { InlineEditDialog } from "@/components/inline-edit-dialog"
import { getActionComponent } from "@/components/action-component-registry"
import { camelToSnakeCase } from "@/lib/utils"
import { RecordDetailContext } from "@/components/record-detail-context"
import type { RecordDetailContextValue } from "@/components/record-detail-context"
import TaskTimeline from "@/components/task-timeline"
import type { FieldChoices, TimelineTask } from "@/lib/task-timeline"

interface FieldConfig {
  widget: "TextInput" | "Textarea" | "Select" | "DateInput" | "DateTimeInput" | "FileInput"
  help_text?: string
  required?: boolean
  choices?: Array<{ value: string; label: string }>
}

interface InlineItem {
  id: string
  [key: string]: unknown
}

interface InlineConfig {
  model_name: string
  alias?: string | null
  verbose_name: string
  verbose_name_plural: string
  fields: string[]
  readonly_fields: string[]
  can_delete: boolean
  items: InlineItem[]
  relationship_type?: 'many_to_many' | 'one_to_many' | 'generic_fk' | null
  hidden_fields?: Record<string, string>
  create_url?: string
  url_templates?: { view?: string; update?: string; delete?: string }
  choices?: FieldChoices
}

interface ActionConfig {
  label: string
  action?: string
  component?: string
  props?: Record<string, any>
  icon?: React.ComponentType
  confirm?: string
  href?: string
  url?: string
  method?: string
}

export interface RecordDetailProps {
  data?: Record<string, unknown>
  fieldsets?: Array<[string, { fields: string[] }]>
  form?: Record<string, FieldConfig>
  inlines?: InlineConfig[]
  detailActions?: Array<ActionConfig[]>
  updateUrl: string
  canDelete?: boolean
  appConfigurations?: string | Record<string, any>
  children?: React.ReactNode
}

function getCookie(name: string): string | null {
  const value = `; ${document.cookie}`
  const parts = value.split(`; ${name}=`)
  if (parts.length === 2) {
    return parts.pop()?.split(';').shift() || null
  }
  return null
}

export default function RecordDetail({
  data: record = {},
  fieldsets = [],
  form = {},
  inlines = [],
  detailActions = [],
  updateUrl,
  canDelete = true,
  appConfigurations,
  children
}: RecordDetailProps) {
  const [isEditing, setIsEditing] = useState(false)
  const [formData, setFormData] = useState<Record<string, unknown>>(record)
  const [errors, setErrors] = useState<Record<string, string[]>>({})
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [generalError, setGeneralError] = useState<string | null>(null)
  const [hasInitialized, setHasInitialized] = useState(false)
  const [editingInline, setEditingInline] = useState<InlineConfig | null>(null)
  const [inlinesData, setInlinesData] = useState<InlineConfig[]>(() => inlines || [])
  const [createDialogState, setCreateDialogState] = useState<{
    open: boolean
    modelName: string
    createUrl: string
    hiddenFields: Record<string, string>
  }>({ open: false, modelName: '', createUrl: '', hiddenFields: {} })

  const editableFields = useRef<Set<string>>(new Set())
  editableFields.current = new Set()

  const deleteUrl = updateUrl && canDelete ? updateUrl.replace('/update', '/delete') : undefined
  const modelName = updateUrl ? updateUrl.split('/')[2] : undefined

  useEffect(() => {
    const recordId = record.id as string | undefined
    if (!hasInitialized || (recordId && formData.id !== recordId)) {
      setFormData(record)
      setHasInitialized(true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [record.id, hasInitialized])

  useEffect(() => {
    if (inlines) {
      setInlinesData(inlines)
    }
  }, [inlines])

  const getFieldsToDisplay = (): string[] => {
    if (fieldsets.length > 0) {
      const fields: string[] = []
      fieldsets.forEach(([, config]) => {
        fields.push(...config.fields)
      })
      return fields
    }
    return Object.keys(form).length > 0 ? Object.keys(form) : Object.keys(record)
  }

  const handleInputChange = (field: string, value: unknown) => {
    setFormData(prev => ({
      ...prev,
      [field]: value
    }))
    if (errors[field]) {
      setErrors(prev => {
        const newErrors = { ...prev }
        delete newErrors[field]
        return newErrors
      })
    }
  }

  const handleSubmit = async () => {
    setIsSubmitting(true)
    setErrors({})
    setGeneralError(null)

    try {
      const courseId = record.id
      if (!courseId) {
        throw new Error("Course ID not found")
      }

      const formDataToSend = new FormData()

      const fieldsToSubmit = children
        ? Object.keys(form).filter(field => editableFields.current.has(field))
        : Object.keys(form)

      fieldsToSubmit.forEach(field => {
        const value = formData[field]

        if (value !== undefined && value !== null) {
          if (Array.isArray(value)) {
            if (value.length > 0) {
              value.forEach(item => {
                if (typeof item === 'object' && 'id' in item) {
                  formDataToSend.append(field, String(item.id))
                } else {
                  formDataToSend.append(field, String(item))
                }
              })
            }
          }
          else if (value instanceof File) {
            formDataToSend.append(field, value)
          }
          else if (typeof value === 'object' && 'id' in value) {
            formDataToSend.append(field, String(value.id))
          }
          else if (typeof value === 'object' && field === 'metadata') {
            formDataToSend.append(field, JSON.stringify(value))
          }
          else {
            formDataToSend.append(field, String(value))
          }
        }
      })

      const csrfToken = getCookie('csrftoken')
      if (!csrfToken) {
        throw new Error("CSRF token not found")
      }

      const url = updateUrl
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'X-CSRFToken': csrfToken,
        },
        body: formDataToSend,
        credentials: 'same-origin'
      })

      if (!response.ok) {
        let errorDetail = null
        try {
          errorDetail = await response.json()
        } catch {
          throw new Error(`Server error ${response.status}: ${response.statusText}`)
        }

        if (errorDetail) {
          if (errorDetail.errors) {
            if (errorDetail.errors.__all__) {
              setGeneralError(errorDetail.errors.__all__.join(' '))
            }
            setErrors(errorDetail.errors)
          } else if (errorDetail.detail) {
            setGeneralError(errorDetail.detail)
          } else if (errorDetail.message) {
            setGeneralError(errorDetail.message)
          } else {
            setGeneralError(`Server error: ${JSON.stringify(errorDetail)}`)
          }
        }
        return
      }

      const result = await response.json()

      if (result.success) {
        if (result.redirect_url) {
          window.location.href = result.redirect_url
        } else {
          window.location.reload()
        }
      } else {
        if (result.errors) {
          if (result.errors.__all__) {
            setGeneralError(result.errors.__all__.join(' '))
          }
          setErrors(result.errors)
        }
      }
    } catch (error) {
      console.error('Error submitting form:', error)
      setGeneralError('An error occurred while saving. Please try again.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleCancel = () => {
    setIsEditing(false)
    setFormData(record)
    setErrors({})
    setGeneralError(null)
  }

  const handleInlineSave = async (addIds: string[], removeIds: string[]) => {
    if (!editingInline) return
    
    const modelName = (record.id as string).split('-')[0] || 'Model'
    const inlineModelName = editingInline.model_name
    const recordId = record.id as string
    
    const inlineUpdateUrl = updateUrl.replace('/update', `/inline/${inlineModelName}/update`)
    
    const response = await fetch(inlineUpdateUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRFToken': getCookie('csrftoken') || '',
      },
      body: JSON.stringify({
        add: addIds,
        remove: removeIds
      })
    })
    
    if (!response.ok) {
      const errorData = await response.json()
      throw new Error(errorData.error || 'Failed to update')
    }
    
    await response.json() // Still consume the response to complete the request
  }

  const HtmlFieldRenderer = ({ htmlContent, fieldName }: { htmlContent: string, fieldName: string }) => {
    const containerRef = useRef<HTMLDivElement>(null)
    
    useEffect(() => {
      if (containerRef.current) {
        containerRef.current.innerHTML = htmlContent
        
        if ((window as any).mountReactComponents) {
          setTimeout(() => {
            const componentElements = containerRef.current?.querySelectorAll('[data-react-component]')
            if (componentElements && componentElements.length > 0) {
              (window as any).mountReactComponents()
            }
          }, 0)
        }
      }
    }, [htmlContent])
    
    return <div ref={containerRef} data-field-name={fieldName}></div>
  }

  const renderField = (field: string, options?: { editable?: boolean }) => {
    const fieldConfig = form[field]
    const value = formData[field]

    const editable = options?.editable ?? true
    const canEdit = Boolean(fieldConfig) && editable
    if (canEdit) {
      editableFields.current.add(field)
    }

    let displayValue = ''
    let selectValue = '' // For Select widget, we need the ID
    
    if (value === null || value === undefined) {
      displayValue = ''
      selectValue = ''
    } else if (typeof value === 'object' && 'name' in value) {
      displayValue = String(value.name)
      selectValue = 'id' in value ? String(value.id) : String(value.name)
    } else if (typeof value === 'object' && 'id' in value) {
      displayValue = String(value.id)
      selectValue = String(value.id)
    } else {
      displayValue = String(value)
      selectValue = String(value)
    }
    
    const fieldErrors = errors[field]

    const isHtmlWithReactComponent = typeof displayValue === 'string' && 
      displayValue.includes('data-react-component=')

    if (!isEditing || !canEdit) {

      if (isHtmlWithReactComponent) {
        return (
          <div key={field} className="py-3 sm:grid sm:grid-cols-3 sm:gap-4 sm:py-4">
            <dt className="text-sm font-medium text-gray-500 sm:pt-1.5">
              {field.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}
            </dt>
            <dd className="mt-1 text-sm text-gray-900 sm:col-span-2 sm:mt-0">
              <HtmlFieldRenderer htmlContent={displayValue} fieldName={field} />
            </dd>
          </div>
        )
      }

      let displayText = displayValue || '-'
      if (fieldConfig?.widget === 'Select' && fieldConfig.choices && displayValue) {
        const choice = fieldConfig.choices.find(c => c.value === displayValue)
        displayText = choice ? choice.label : displayValue
      }

      if (displayValue && typeof displayValue === 'string' && displayValue.match(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/)) {
        const date = new Date(displayValue)
        displayText = new Intl.DateTimeFormat('en-US', {
          month: '2-digit',
          day: '2-digit',
          year: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
          hour12: true
        }).format(date)
      }
      
      const isForeignKey = typeof value === 'object' && value !== null && 'id' in value && 'name' in value

      let displayContent: React.ReactNode = <span>{displayText}</span>
      if (isForeignKey && value.id) {
        const relatedModelName = 'model' in value ? String(value.model) : field
        const detailUrl = `/r/${relatedModelName}/${value.id}/view`
        displayContent = (
          <a href={detailUrl} className="font-bold hover:underline">
            {displayText}
          </a>
        )
      }

      if (fieldConfig?.widget === 'Textarea' && displayText !== '-') {
        displayContent = (
          <div className="whitespace-pre-wrap max-h-40 overflow-y-auto bg-gray-50 border border-gray-200 rounded-md p-3 text-sm">
            {displayText}
          </div>
        )
      }

      if (fieldConfig?.widget === 'FileInput') {
        const help = typeof fieldConfig.help_text === 'string' ? fieldConfig.help_text : ''
        const fileUrl = help.match(/https?:\/\/\S+/)?.[0]
        if (fileUrl) {
          const [before, after] = help.split(fileUrl)
          displayContent = (
            <span>
              {before}
              <a
                href={fileUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-bold hover:underline break-all"
              >
                {fileUrl}
              </a>
              {after}
            </span>
          )
        } else {
          displayContent = <span>-</span>
        }
      }

      return (
        <div key={field} className="py-3 sm:grid sm:grid-cols-3 sm:gap-4 sm:py-4">
          <dt className="text-sm font-medium text-gray-500 sm:pt-1.5">
            {field.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}
          </dt>
          <dd className="mt-1 text-sm text-gray-900 sm:col-span-2 sm:mt-0 flex justify-between items-center">
            {displayContent}
            {canEdit && (
              <Button
                onClick={() => setIsEditing(true)}
                size="sm"
                variant="ghost"
                className="ml-2"
                disabled={isEditing}
              >
                <Pencil className="h-4 w-4" />
              </Button>
            )}
          </dd>
        </div>
      )
    }

    return (
      <div key={field} className="py-3 sm:grid sm:grid-cols-3 sm:gap-4 sm:py-4">
        <Label htmlFor={field} className="text-sm font-medium text-gray-500 sm:pt-1.5">
          {field.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}
          {fieldConfig.required && <span className="text-red-500 ml-1">*</span>}
        </Label>
        <div className="mt-1 sm:col-span-2 sm:mt-0">
          {fieldConfig.widget === 'Select' && fieldConfig.choices ? (
            <Select
              value={selectValue}
              onValueChange={(value) => handleInputChange(field, value)}
              disabled={isSubmitting}
            >
              <SelectTrigger className={fieldErrors ? 'border-red-500' : ''}>
                <SelectValue placeholder="Select an option..." />
              </SelectTrigger>
              <SelectContent>
                {fieldConfig.choices.map((choice) => (
                  <SelectItem key={choice.value} value={choice.value}>
                    {choice.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : fieldConfig.widget === 'Textarea' ? (
            <Textarea
              id={field}
              value={displayValue}
              onChange={(e) => handleInputChange(field, e.target.value)}
              className={fieldErrors ? 'border-red-500' : ''}
              rows={4}
              disabled={isSubmitting}
            />
          ) : fieldConfig.widget === 'DateInput' ? (
            <Input
              id={field}
              type="date"
              value={typeof displayValue === 'string' ? displayValue.slice(0, 10) : ''}
              onChange={(e) => handleInputChange(field, e.target.value)}
              className={fieldErrors ? 'border-red-500' : ''}
              disabled={isSubmitting}
            />
          ) : fieldConfig.widget === 'DateTimeInput' ? (
            <Input
              id={field}
              type="datetime-local"
              value={typeof displayValue === 'string' ? displayValue.slice(0, 16) : ''}
              onChange={(e) => handleInputChange(field, e.target.value)}
              className={fieldErrors ? 'border-red-500' : ''}
              disabled={isSubmitting}
            />
          ) : fieldConfig.widget === 'FileInput' ? (
            <Input
              id={field}
              type="file"
              onChange={(e) => handleInputChange(field, e.target.files?.[0] ?? null)}
              className={fieldErrors ? 'border-red-500' : ''}
              disabled={isSubmitting}
            />
          ) : (
            <Input
              id={field}
              type="text"
              value={displayValue}
              onChange={(e) => handleInputChange(field, e.target.value)}
              className={fieldErrors ? 'border-red-500' : ''}
              disabled={isSubmitting}
            />
          )}
          {fieldConfig.help_text && (
            <p className="mt-1 text-sm text-gray-500">{fieldConfig.help_text}</p>
          )}
          {fieldErrors && fieldErrors.map((error, index) => (
            <p key={index} className="mt-1 text-sm text-red-600">{error}</p>
          ))}
        </div>
      </div>
    )
  }

  const renderInlineTable = (inline: InlineConfig, inlineIndex: number = 0): React.ReactNode => (
    <div key={inlineIndex} className="bg-white shadow sm:rounded-lg mb-6">
      <div className="px-4 py-5 sm:px-6 flex justify-between items-center">
        <h3 className="text-lg font-medium leading-6 text-gray-900">
          {inline.verbose_name_plural}
        </h3>
        {/* Conditionally render button based on relationship type */}
        {inline.relationship_type === 'many_to_many' ? (
          <Button
            size="sm"
            variant="outline"
            onClick={() => setEditingInline(inline)}
            disabled={isEditing}
          >
            <Edit className="h-4 w-4 mr-1" />
            Edit
          </Button>
        ) : inline.relationship_type === 'one_to_many' ? (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              const parentFieldName = modelName ? camelToSnakeCase(modelName) : ''
              const createUrl = inline.create_url || `/m/${inline.model_name}/create`

              setCreateDialogState({
                open: true,
                modelName: inline.model_name,
                createUrl,
                hiddenFields: { [parentFieldName]: record.id as string }
              })
            }}
            disabled={isEditing}
          >
            <Plus className="h-4 w-4 mr-1" />
            New
          </Button>
        ) : inline.relationship_type === 'generic_fk' ? (
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                const createUrl = inline.create_url || `/m/${inline.model_name}/create`
                setCreateDialogState({
                  open: true,
                  modelName: inline.model_name,
                  createUrl,
                  hiddenFields: inline.hidden_fields || {}
                })
              }}
              disabled={isEditing}
            >
              <Plus className="h-4 w-4 mr-1" />
              New
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setEditingInline(inline)}
              disabled={isEditing}
            >
              <Edit className="h-4 w-4 mr-1" />
              Edit
            </Button>
          </div>
        ) : (
          <Button
            size="sm"
            variant="outline"
            onClick={() => setEditingInline(inline)}
            disabled={isEditing}
          >
            <Edit className="h-4 w-4 mr-1" />
            Edit
          </Button>
        )}
      </div>
      <div className="border-t border-gray-200">
        {inline.items.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  {inline.fields.map((field) => (
                    <th
                      key={field}
                      scope="col"
                      className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider"
                    >
                      {field === 'object_link'
                        ? inline.verbose_name
                        : field.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {inline.items.map((item) => (
                  <tr key={item.id}>
                    {inline.fields.map((field, fieldIndex) => {
                      const value = item[field]
                      let displayValue = ''

                      if (value === null || value === undefined) {
                        displayValue = '-'
                      } else if (typeof value === 'object' && 'name' in value) {
                        displayValue = String(value.name)
                      } else if (typeof value === 'object' && 'id' in value) {
                        displayValue = String(value.id)
                      } else {
                        displayValue = String(value)
                      }

                      if (displayValue && displayValue !== '-' && displayValue.match(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/)) {
                        const date = new Date(displayValue)
                        displayValue = new Intl.DateTimeFormat('en-US', {
                          month: '2-digit',
                          day: '2-digit',
                          year: 'numeric',
                          hour: 'numeric',
                          minute: '2-digit',
                          hour12: true
                        }).format(date)
                      }

                      const isClickableField = fieldIndex === 0 || field === 'object_link'
                      const detailUrl = inline.url_templates?.view
                        ? inline.url_templates.view.replace('{id}', String(item.id))
                        : `/r/${inline.model_name}/${item.id}/view`

                      return (
                        <td key={field} className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                          {isClickableField && displayValue !== '-' ? (
                            <a
                              href={detailUrl}
                              className="font-bold hover:underline"
                            >
                              {displayValue}
                            </a>
                          ) : (
                            displayValue
                          )}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="px-4 py-5 sm:px-6 text-sm text-gray-500">
            No {inline.verbose_name_plural.toLowerCase()} found.
          </div>
        )}
      </div>
    </div>
  )

  const renderInline = (
    inlineModelName: string,
    options?: { fields?: string[]; title?: string }
  ): React.ReactNode => {
    const name = inlineModelName.toLowerCase()
    const inline = inlinesData.find(
      i => i.model_name?.toLowerCase() === name || i.alias?.toLowerCase() === name
    )
    if (!inline) return null

    const resolved: InlineConfig = {
      ...inline,
      ...(options?.fields ? { fields: options.fields } : {}),
      ...(options?.title ? { verbose_name_plural: options.title } : {}),
    }
    return renderInlineTable(resolved)
  }

  const findInline = (inlineModelName: string): InlineConfig | undefined => {
    const name = inlineModelName.toLowerCase()
    return inlinesData.find(
      i => i.model_name?.toLowerCase() === name || i.alias?.toLowerCase() === name
    )
  }

  const patchInlineItem = (
    inlineModelName: string,
    itemId: string,
    changes: Record<string, unknown>
  ) => {
    setInlinesData(prev =>
      prev.map(inline =>
        inline.model_name === inlineModelName
          ? {
              ...inline,
              items: inline.items.map(item =>
                item.id === itemId ? { ...item, ...changes } : item
              ),
            }
          : inline
      )
    )
  }

  const removeInlineItem = (inlineModelName: string, itemId: string) => {
    setInlinesData(prev =>
      prev.map(inline =>
        inline.model_name === inlineModelName
          ? { ...inline, items: inline.items.filter(item => item.id !== itemId) }
          : inline
      )
    )
  }

  const renderTaskTimeline = (
    inlineModelName: string,
    options?: { title?: string }
  ): React.ReactNode => {
    const inline = findInline(inlineModelName)
    if (!inline) return null

    return (
      <TaskTimeline
        title={options?.title || inline.verbose_name_plural}
        tasks={inline.items as TimelineTask[]}
        choices={inline.choices}
        urlTemplates={inline.url_templates}
        canDelete={inline.can_delete}
        disabled={isEditing}
        onCreate={
          inline.create_url
            ? () =>
                setCreateDialogState({
                  open: true,
                  modelName: inline.model_name,
                  createUrl: inline.create_url as string,
                  hiddenFields: inline.hidden_fields || {},
                })
            : undefined
        }
        onTaskChange={(taskId, changes) =>
          patchInlineItem(inline.model_name, taskId, changes)
        }
        onTaskDelete={taskId => removeInlineItem(inline.model_name, taskId)}
      />
    )
  }

  const contextValue: RecordDetailContextValue = {
    record: formData,
    isEditing,
    renderField,
    renderInline,
    renderTaskTimeline,
  }

  const fieldsToDisplay = getFieldsToDisplay()
  const hasFormConfig = Object.keys(form).length > 0

  return (
    <RecordDetailContext.Provider value={contextValue}>
    <SidebarProvider>
      <AppSidebar appConfigurations={appConfigurations} />
      <SidebarInset>
        <header className="flex h-14 shrink-0 items-center gap-2">
          <div className="flex flex-1 items-center gap-2 px-3">
            <SidebarTrigger />
            <Separator
              orientation="vertical"
              className="mr-2 data-[orientation=vertical]:h-4"
            />
            <Breadcrumb>
              <BreadcrumbList>
                <BreadcrumbItem>
                  <BreadcrumbPage className="line-clamp-1">
                    {record.name ? String(record.name) : 'Record Detail'}
                  </BreadcrumbPage>
                </BreadcrumbItem>
              </BreadcrumbList>
            </Breadcrumb>
          </div>
          <div className="ml-auto px-3 flex items-center gap-2">
            <NavActions 
              deleteUrl={deleteUrl} 
              modelName={modelName}
              groups={detailActions}
            />
          </div>
        </header>
        <div className={`record-detail-content flex flex-1 flex-col gap-4 px-4 py-10 ${isEditing ? 'pb-24' : ''}`}>
          <div className="max-w-4xl">
            {generalError && (
              <Alert variant="destructive" className="general-error mb-4">
                <AlertDescription>{generalError}</AlertDescription>
              </Alert>
            )}

            {children ? children : (
            <>
            {/* Render all fieldsets */}
            {fieldsets.length > 0 ? (
              fieldsets.map(([title, config], index) => (
                <div key={index} className="bg-white shadow sm:rounded-lg mb-6">
                  <div className="px-4 py-5 sm:px-6">
                    <h3 className="text-lg font-medium leading-6 text-gray-900">
                      {title}
                    </h3>
                  </div>
                  <div className="border-t border-gray-200">
                    <dl className="divide-y divide-gray-200 px-4 sm:px-6">
                      {config.fields.map(field => renderField(field))}
                    </dl>
                  </div>
                </div>
              ))
            ) : (
              <div className="bg-white shadow sm:rounded-lg">
                <div className="px-4 py-5 sm:px-6">
                  <h3 className="text-lg font-medium leading-6 text-gray-900">
                    Information
                  </h3>
                </div>
                <div className="border-t border-gray-200">
                  <dl className="divide-y divide-gray-200 px-4 sm:px-6">
                    {fieldsToDisplay.map(field => renderField(field))}
                  </dl>
                </div>
              </div>
            )}

            {/* Render inline models */}
            {inlinesData && inlinesData.length > 0 && (
              <div className="mt-8">
                {inlinesData.map((inline, inlineIndex) => renderInlineTable(inline, inlineIndex))}
              </div>
            )}
            </>
            )}
          </div>
        </div>
      </SidebarInset>
      
      {/* Inline Edit Dialog */}
      {editingInline && (
        <InlineEditDialog
          isOpen={!!editingInline}
          onClose={() => setEditingInline(null)}
          inlineConfig={editingInline}
          onSave={handleInlineSave}
          modelName={record.name ? String(record.name) : 'Record'}
          recordId={record.id as string}
        />
      )}
      
      {/* Fixed bottom bar for edit mode */}
      {hasFormConfig && isEditing && (
        <div className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 px-4 py-3 shadow-lg z-50">
          <div className="max-w-4xl mx-auto flex justify-end gap-2">
            <Button
              onClick={handleCancel}
              size="sm"
              variant="outline"
              disabled={isSubmitting}
            >
              <X className="h-4 w-4 mr-1" />
              Cancel
            </Button>
            <Button
              onClick={handleSubmit}
              size="sm"
              disabled={isSubmitting}
            >
              <Save className="h-4 w-4 mr-1" />
              {isSubmitting ? 'Saving...' : 'Save'}
            </Button>
          </div>
        </div>
      )}
      
      {/* Create Record Dialog for one-to-many and generic_fk relationships */}
      <CreateRecordDialog
        open={createDialogState.open}
        onOpenChange={(open) => setCreateDialogState(prev => ({ ...prev, open }))}
        createUrl={createDialogState.createUrl}
        modelName={createDialogState.modelName}
        hiddenFields={createDialogState.hiddenFields}
        onSuccess={(data) => {
          window.location.reload()
        }}
      />
    </SidebarProvider>
    </RecordDetailContext.Provider>
  )
}