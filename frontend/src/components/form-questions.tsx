import { useEffect, useRef, useState } from "react"
import { AlertCircle, ArrowDown, ArrowUp, Circle, Pencil, Plus, Square, Trash2 } from "lucide-react"

import { useRecordDetail } from "@/components/record-detail-context"
import { Alert, AlertDescription } from "@/components/ui/alert"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button, buttonVariants } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { getCsrfToken } from "@/lib/cookies"

export type Config = Record<string, any>

export interface FormQuestion {
  question_id: string
  kind: string
  required: boolean
  config: Config
}

export interface FormItem {
  item_id: string
  kind: string
  title: string
  description: string
  config: Config
  questions: FormQuestion[]
}

interface FormState {
  form: { items: FormItem[] }
  can_edit: boolean
}

type Errors = Record<string, string[]>

const QUESTION_TYPES: { value: string; label: string; settings: Config; hint: string }[] = [
  {
    value: "choice",
    label: "Choice",
    settings: { type: "radio", options: [{ value: "Option 1" }] },
    hint: '"type" is "radio", "checkbox" or "drop_down", and each option is {"value": "…"}. Add {"is_other": true} for an "Other" option.',
  },
  {
    value: "text",
    label: "Text",
    settings: {},
    hint: 'Add "paragraph": true for a long answer.',
  },
  {
    value: "scale",
    label: "Linear scale",
    settings: { low: 1, high: 5 },
    hint: '"low" and "high" are whole numbers; "low_label" and "high_label" are optional.',
  },
  {
    value: "date",
    label: "Date",
    settings: {},
    hint: 'Add "include_year": true or "include_time": true to ask for them too.',
  },
  {
    value: "time",
    label: "Time",
    settings: {},
    hint: 'Add "duration": true for a length of time instead of a time of day.',
  },
  {
    value: "file_upload",
    label: "File upload",
    settings: {},
    hint: 'Optional: "types" (e.g. ["pdf", "image"]), "max_files", and "max_file_size" in bytes.',
  },
  {
    value: "rating",
    label: "Rating",
    settings: { rating_scale_level: 5, icon_type: "star" },
    hint: '"rating_scale_level" is the number of icons; "icon_type" is "star", "heart" or "thumb_up".',
  },
  {
    value: "grid",
    label: "Grid",
    settings: { grid: { columns: { type: "radio", options: [{ value: "Column 1" }] } } },
    hint: 'The columns every row is answered from: "type" is "radio" or "checkbox", and each option is {"value": "…"}.',
  },
]

const settingsFor = (type: string): Config =>
  QUESTION_TYPES.find((option) => option.value === type)?.settings ?? {}

const toJson = (value: unknown) => JSON.stringify(value, null, 2)

const CHOICE_LABELS: Record<string, string> = {
  radio: "Multiple choice",
  checkbox: "Checkboxes",
  drop_down: "Dropdown",
}

const ITEM_LABELS: Record<string, string> = {
  page_break: "Section",
  text: "Text",
  image: "Image",
  video: "Video",
}

const RATING_ICONS: Record<string, string> = {
  star: "stars",
  heart: "hearts",
  thumb_up: "thumbs up",
}

function isQuestionItem(item: FormItem) {
  return item.kind === "question" || item.kind === "question_group"
}

function typeLabel(item: FormItem): string {
  if (item.kind === "question_group") {
    return item.config.grid?.columns?.type === "checkbox" ? "Checkbox grid" : "Multiple choice grid"
  }
  const question = item.questions[0]
  if (item.kind !== "question" || !question) return ITEM_LABELS[item.kind] ?? item.kind
  const { config } = question
  switch (question.kind) {
    case "choice":
      return CHOICE_LABELS[config.type] ?? "Choice"
    case "text":
      return config.paragraph ? "Paragraph" : "Short answer"
    case "scale":
      return "Linear scale"
    case "date":
      return "Date"
    case "time":
      return config.duration ? "Duration" : "Time"
    case "file_upload":
      return "File upload"
    case "rating":
      return "Rating"
    default:
      return question.kind
  }
}

function formatSize(bytes: number) {
  if (bytes >= 1_000_000) return `${+(bytes / 1_000_000).toFixed(1)} MB`
  if (bytes >= 1_000) return `${+(bytes / 1_000).toFixed(1)} KB`
  return `${bytes} bytes`
}

function settingsSummary(question: FormQuestion): string | null {
  const { config } = question
  switch (question.kind) {
    case "scale": {
      const end = (value: unknown, label?: string) => (label ? `${value} (${label})` : String(value))
      return `${end(config.low, config.low_label)} to ${end(config.high, config.high_label)}`
    }
    case "date":
      return `Answered as ${config.include_year ? "YYYY-" : ""}MM-DD${config.include_time ? " HH:MM" : ""}`
    case "file_upload": {
      const parts = [
        config.types?.length ? `Types: ${config.types.join(", ")}` : null,
        config.max_files ? `Up to ${config.max_files} file${config.max_files === 1 ? "" : "s"}` : null,
        config.max_file_size ? `${formatSize(config.max_file_size)} each` : null,
      ]
      return parts.filter(Boolean).join(" · ") || null
    }
    case "rating":
      return `${config.rating_scale_level} ${RATING_ICONS[config.icon_type] ?? config.icon_type}`
    default:
      return null
  }
}

function Options({ config }: { config: Config }) {
  const options: Config[] = Array.isArray(config.options) ? config.options : []
  const Marker = config.type === "checkbox" ? Square : Circle
  return (
    <ul className="mt-2 space-y-1 text-sm text-gray-700">
      {options.map((option, index) => (
        <li key={index} className="flex items-center gap-2">
          {config.type === "drop_down" ? (
            <span className="w-4 text-right text-xs text-gray-400">{index + 1}.</span>
          ) : (
            <Marker className="h-3.5 w-3.5 shrink-0 text-gray-400" />
          )}
          {option.is_other ? <span className="italic text-gray-500">Other…</span> : option.value}
        </li>
      ))}
    </ul>
  )
}

function ItemDetails({ item }: { item: FormItem }) {
  if (item.kind === "question_group") {
    return (
      <div className="mt-2 grid gap-4 sm:grid-cols-2">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-gray-500">Rows</p>
          <ul className="mt-2 space-y-1 text-sm text-gray-700">
            {item.questions.map((row) => (
              <li key={row.question_id}>
                {row.config.title}
                {row.required && <span className="ml-1 text-red-500">*</span>}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-gray-500">Columns</p>
          <Options config={item.config.grid?.columns ?? {}} />
        </div>
      </div>
    )
  }
  if (item.kind === "image" || item.kind === "video") {
    const text = item.kind === "image"
      ? item.config.image?.alt_text || item.config.image?.source_uri
      : [item.config.video?.youtube_uri, item.config.caption].filter(Boolean).join(" · ")
    return text ? <p className="mt-1 break-all text-sm text-gray-600">{text}</p> : null
  }
  const question = item.questions[0]
  if (item.kind !== "question" || !question) return null
  if (question.kind === "choice") return <Options config={question.config} />
  const summary = settingsSummary(question)
  return summary ? <p className="mt-1 text-sm text-gray-600">{summary}</p> : null
}

interface ItemRowProps {
  item: FormItem
  number?: number
  onEdit?: () => void
  onDelete?: () => void
  onMove?: (offset: -1 | 1) => void
  canMoveUp?: boolean
  canMoveDown?: boolean
  focusArrow?: -1 | 1
}

function ItemRow({ item, number, onEdit, onDelete, onMove, canMoveUp, canMoveDown, focusArrow }: ItemRowProps) {
  const required = item.kind === "question" && item.questions[0]?.required
  const upRef = useRef<HTMLButtonElement>(null)
  const downRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (focusArrow === undefined) return
    const [used, other] = focusArrow === -1 ? [upRef, downRef] : [downRef, upRef]
    const target = used.current?.disabled ? other : used
    target.current?.focus()
  }, [focusArrow])

  return (
    <li className="px-4 py-4 sm:px-6">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-gray-900">
            {number !== undefined && <span className="mr-2 text-gray-500">{number}.</span>}
            {item.title || <span className="italic text-gray-500">Untitled</span>}
            {required && <span className="ml-1 text-red-500">*</span>}
          </p>
          <p className="mt-0.5 text-xs uppercase tracking-wider text-gray-500">{typeLabel(item)}</p>
          {item.description && (
            <p className="mt-1 whitespace-pre-wrap text-sm text-gray-600">{item.description}</p>
          )}
          <ItemDetails item={item} />
        </div>
        {isQuestionItem(item) && onEdit && onDelete && (
          <div className="flex shrink-0 gap-1">
            <Button size="sm" variant="ghost" onClick={onEdit} aria-label="Edit question">
              <Pencil className="h-4 w-4" />
            </Button>
            <Button size="sm" variant="ghost" onClick={onDelete} aria-label="Delete question">
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        )}
        {onMove && (
          <div className="flex shrink-0 gap-1">
            <Button
              ref={upRef}
              size="sm"
              variant="ghost"
              onClick={() => onMove(-1)}
              disabled={!canMoveUp}
              aria-label="Move up"
            >
              <ArrowUp className="h-4 w-4" />
            </Button>
            <Button
              ref={downRef}
              size="sm"
              variant="ghost"
              onClick={() => onMove(1)}
              disabled={!canMoveDown}
              aria-label="Move down"
            >
              <ArrowDown className="h-4 w-4" />
            </Button>
          </div>
        )}
      </div>
    </li>
  )
}

function FieldErrors({ messages }: { messages?: string[] }) {
  if (!messages?.length) return null
  return (
    <>
      {messages.map((message, index) => (
        <p key={index} className="text-sm text-red-600">{message}</p>
      ))}
    </>
  )
}

interface Row {
  key: string
  question_id?: string
  title: string
  required: boolean
}

let nextRowKey = 0
const newRow = (title = ""): Row => ({ key: `new-${nextRowKey++}`, title, required: false })

interface QuestionDialogProps {
  apiUrl: string
  item: FormItem | null
  onClose: () => void
  onSaved: (state: FormState) => void
}

function QuestionDialog({ apiUrl, item, onClose, onSaved }: QuestionDialogProps) {
  const isGridItem = item?.kind === "question_group"
  const question = isGridItem ? undefined : item?.questions[0]
  const [type, setType] = useState(item === null ? "choice" : isGridItem ? "grid" : question?.kind ?? "choice")
  const [title, setTitle] = useState(item?.title ?? "")
  const [description, setDescription] = useState(item?.description ?? "")
  const [required, setRequired] = useState(question?.required ?? false)
  const [settings, setSettings] = useState(() =>
    toJson(item === null ? settingsFor("choice") : isGridItem ? item.config : question?.config ?? {})
  )
  const [rows, setRows] = useState<Row[]>(() =>
    item !== null && isGridItem
      ? item.questions.map((row) => ({
          key: row.question_id,
          question_id: row.question_id,
          title: row.config.title ?? "",
          required: row.required,
        }))
      : [newRow("Row 1")]
  )
  const [errors, setErrors] = useState<Errors>({})
  const [saving, setSaving] = useState(false)

  const grid = type === "grid"
  const settingsKey = grid ? "config" : "questions.0.config"
  const hint = QUESTION_TYPES.find((option) => option.value === type)?.hint
  const fieldKeys = new Set([
    "title",
    "description",
    settingsKey,
    ...(grid ? rows.map((_, index) => `questions.${index}.config`) : []),
  ])
  const otherErrors = Object.entries(errors)
    .filter(([key]) => !fieldKeys.has(key))
    .flatMap(([, messages]) => messages)

  function changeType(value: string) {
    setType(value)
    setSettings(toJson(settingsFor(value)))
    setErrors({})
  }

  function updateRow(index: number, changes: Partial<Row>) {
    setRows((current) => current.map((row, at) => (at === index ? { ...row, ...changes } : row)))
  }

  function removeRow(index: number) {
    setRows((current) => current.filter((_, at) => at !== index))
    setErrors({}) // row errors are keyed by position, which just shifted
  }

  async function save() {
    let config: Config
    try {
      config = JSON.parse(settings)
    } catch {
      setErrors({ [settingsKey]: ["Settings must be valid JSON."] })
      return
    }
    const body = grid
      ? {
          ...(item ? {} : { kind: "question_group" }),
          title,
          description,
          config,
          questions: rows.map((row) => ({
            ...(row.question_id ? { question_id: row.question_id } : { kind: "row" }),
            required: row.required,
            config: { title: row.title },
          })),
        }
      : {
          ...(item ? {} : { kind: "question" }),
          title,
          description,
          questions: [
            {
              ...(question ? { question_id: question.question_id } : { kind: type }),
              required,
              config,
            },
          ],
        }

    setSaving(true)
    setErrors({})
    try {
      const response = await fetch(item ? `${apiUrl}items/${item.item_id}/` : `${apiUrl}items/`, {
        method: item ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json", "X-CSRFToken": getCsrfToken() },
        body: JSON.stringify(body),
      })
      const data = await response.json().catch(() => null)
      if (response.ok && data) {
        onSaved(data)
        return
      }
      setErrors(data?.errors ?? { __all__: [`Saving failed (${response.status}).`] })
    } catch {
      setErrors({ __all__: ["Saving failed. Check your connection and try again."] })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle>{item ? "Edit question" : "Add question"}</DialogTitle>
          <DialogDescription>
            {item === null
              ? "It's added to the end of the form."
              : grid
                ? "Answers already given are kept, except those to rows you remove."
                : "Answers already given are kept."}
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(event) => { event.preventDefault(); save() }}
          className="flex flex-col flex-1 min-h-0 overflow-hidden"
        >
          <div className="flex-1 overflow-y-auto px-1">
            {otherErrors.length > 0 && (
              <Alert variant="destructive" className="mt-4">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>
                  {otherErrors.map((message, index) => <p key={index}>{message}</p>)}
                </AlertDescription>
              </Alert>
            )}
            <div className="grid gap-4 py-4">
              <div className="grid gap-2">
                <Label htmlFor="question-type">Type</Label>
                <Select value={type} onValueChange={changeType} disabled={item !== null || saving}>
                  <SelectTrigger id="question-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {QUESTION_TYPES.map((option) => (
                      <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {item && (
                  <p className="text-sm text-gray-500">
                    The type can't be changed. To change it, delete this question and add a new one.
                  </p>
                )}
              </div>

              <div className="grid gap-2">
                <Label htmlFor="question-title">Question</Label>
                <Input
                  id="question-title"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  disabled={saving}
                />
                <FieldErrors messages={errors.title} />
              </div>

              <div className="grid gap-2">
                <Label htmlFor="question-description">Description</Label>
                <Textarea
                  id="question-description"
                  rows={2}
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  disabled={saving}
                />
                <FieldErrors messages={errors.description} />
              </div>

              {grid ? (
                <div className="grid gap-2">
                  <Label>Rows</Label>
                  {rows.map((row, index) => (
                    <div key={row.key} className="grid gap-1">
                      <div className="flex items-center gap-2">
                        <Input
                          aria-label={`Row ${index + 1}`}
                          value={row.title}
                          onChange={(event) => updateRow(index, { title: event.target.value })}
                          disabled={saving}
                        />
                        <label className="flex shrink-0 items-center gap-1.5 text-sm text-gray-600">
                          <Checkbox
                            checked={row.required}
                            onCheckedChange={(value) => updateRow(index, { required: value === true })}
                            disabled={saving}
                          />
                          Required
                        </label>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Remove row ${index + 1}`}
                          onClick={() => removeRow(index)}
                          disabled={saving || rows.length === 1}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                      <FieldErrors messages={errors[`questions.${index}.config`]} />
                    </div>
                  ))}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="justify-self-start"
                    onClick={() => setRows((current) => [...current, newRow()])}
                    disabled={saving}
                  >
                    <Plus className="h-4 w-4 mr-1" />
                    Add row
                  </Button>
                </div>
              ) : (
                <label className="flex items-center gap-2 text-sm text-gray-900">
                  <Checkbox
                    checked={required}
                    onCheckedChange={(value) => setRequired(value === true)}
                    disabled={saving}
                  />
                  Required
                </label>
              )}

              <div className="grid gap-2">
                <Label htmlFor="question-settings">{grid ? "Grid settings (JSON)" : "Settings (JSON)"}</Label>
                <Textarea
                  id="question-settings"
                  rows={8}
                  spellCheck={false}
                  className="font-mono text-xs"
                  value={settings}
                  onChange={(event) => setSettings(event.target.value)}
                  disabled={saving}
                />
                {hint && <p className="text-sm text-gray-500">{hint}</p>}
                <FieldErrors messages={errors[settingsKey]} />
              </div>
            </div>
          </div>
          <DialogFooter className="mt-4">
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export default function FormQuestions() {
  const { record } = useRecordDetail()
  const apiUrl = `/api/forms/${String(record.id)}/`
  const [state, setState] = useState<FormState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<FormItem | "new" | null>(null)
  const [deleting, setDeleting] = useState<FormItem | null>(null)
  const [moving, setMoving] = useState(false)
  const [lastMove, setLastMove] = useState<{ itemId: string; offset: -1 | 1 } | null>(null)

  useEffect(() => {
    let ignore = false
    fetch(apiUrl)
      .then((response) => (response.ok ? response.json() : Promise.reject(response.status)))
      .then((data: FormState) => {
        if (!ignore) setState(data)
      })
      .catch(() => {
        if (!ignore) setError("Couldn't load the questions.")
      })
    return () => {
      ignore = true
    }
  }, [apiUrl])

  async function handleDelete(item: FormItem) {
    setError(null)
    try {
      const response = await fetch(`${apiUrl}items/${item.item_id}/`, {
        method: "DELETE",
        headers: { "X-CSRFToken": getCsrfToken() },
      })
      if (!response.ok) throw new Error(`Deleting failed (${response.status})`)
      setState(await response.json())
    } catch {
      setError("Couldn't delete the question. Please try again.")
    }
  }

  async function handleMove(item: FormItem, index: number, offset: -1 | 1) {
    setError(null)
    setLastMove(null)
    setMoving(true)
    try {
      const response = await fetch(`${apiUrl}items/${item.item_id}/move/`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRFToken": getCsrfToken() },
        body: JSON.stringify({ index: index + offset }),
      })
      if (!response.ok) throw new Error(`Moving failed (${response.status})`)
      setState(await response.json())
    } catch {
      setError("Couldn't save the new order. Please try again.")
    } finally {
      setMoving(false)
      setLastMove({ itemId: item.item_id, offset })
    }
  }

  const items = state?.form.items ?? []
  const canEdit = state?.can_edit ?? false
  const numbers = new Map(
    items.filter(isQuestionItem).map((item, index): [string, number] => [item.item_id, index + 1])
  )

  return (
    <div className="bg-white shadow sm:rounded-lg mb-6">
      <div className="px-4 py-5 sm:px-6 flex justify-between items-center">
        <h3 className="text-lg font-medium leading-6 text-gray-900">Questions</h3>
        {canEdit && (
          <Button size="sm" variant="outline" onClick={() => setEditing("new")}>
            <Plus className="h-4 w-4 mr-1" />
            Add question
          </Button>
        )}
      </div>
      <div className="border-t border-gray-200">
        {error && (
          <div className="px-4 pt-4 sm:px-6">
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          </div>
        )}
        {state === null ? (
          !error && <p className="px-4 py-5 sm:px-6 text-sm text-gray-500">Loading questions…</p>
        ) : items.length === 0 ? (
          <p className="px-4 py-5 sm:px-6 text-sm text-gray-500">No questions yet.</p>
        ) : (
          <ol className="divide-y divide-gray-200">
            {items.map((item, index) => (
              <ItemRow
                key={item.item_id}
                item={item}
                number={numbers.get(item.item_id)}
                onEdit={canEdit ? () => setEditing(item) : undefined}
                onDelete={canEdit ? () => setDeleting(item) : undefined}
                onMove={canEdit ? (offset) => handleMove(item, index, offset) : undefined}
                canMoveUp={!moving && index > 0}
                canMoveDown={!moving && index < items.length - 1}
                focusArrow={lastMove?.itemId === item.item_id ? lastMove.offset : undefined}
              />
            ))}
          </ol>
        )}
      </div>

      {editing !== null && (
        <QuestionDialog
          apiUrl={apiUrl}
          item={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(data) => {
            setState(data)
            setEditing(null)
          }}
        />
      )}

      <AlertDialog open={deleting !== null} onOpenChange={(open) => { if (!open) setDeleting(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this question?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting?.title ? `"${deleting.title}"` : "This question"} and every answer already
              given to it will be deleted. This can't be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={buttonVariants({ variant: "destructive" })}
              onClick={() => { if (deleting) handleDelete(deleting) }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
