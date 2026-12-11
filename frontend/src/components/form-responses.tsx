import { useEffect, useState } from "react"
import {
  AlertCircle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  CircleDot,
  Heart,
  Paperclip,
  Square,
  SquareCheck,
  Star,
  ThumbsUp,
  type LucideIcon,
} from "lucide-react"

import type { Config, FormItem, FormQuestion } from "@/components/form-questions"
import { useRecordDetail } from "@/components/record-detail-context"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

interface FileAnswer {
  file_id: string
  file_name: string
  mime_type: string
}

interface Answer {
  text_answers?: { answers: { value: string }[] }
  file_upload_answers?: { answers: FileAnswer[] }
}

type Status = "not_started" | "in_progress" | "completed"

interface FormResponse {
  respondent_email: string | null
  status: Status
  create_time: string
  last_submitted_time: string
  answers: Record<string, Answer>
}

interface ResponsePage {
  form: { items: FormItem[] }
  total: number
  page: number
  response: FormResponse | null
}

const STATUS_BADGES: Record<Status, { label: string; className: string }> = {
  completed: { label: "Completed", className: "border-green-200 bg-green-50 text-green-700" },
  in_progress: { label: "In progress", className: "border-amber-200 bg-amber-50 text-amber-700" },
  not_started: { label: "Not started", className: "border-gray-200 bg-gray-50 text-gray-600" },
}

const RATING_ICONS: Record<string, LucideIcon> = {
  star: Star,
  heart: Heart,
  thumb_up: ThumbsUp,
}

const MAX_MARKERS = 11

function markers(low: number, high: number): number[] | null {
  const count = high - low + 1
  return Number.isInteger(low) && Number.isInteger(high) && count >= 1 && count <= MAX_MARKERS
    ? Array.from({ length: count }, (_, index) => low + index)
    : null
}

const valuesOf = (answer?: Answer) => answer?.text_answers?.answers.map((entry) => entry.value) ?? []

function unmatched(options: Config[], values: string[]) {
  const listed = new Set(options.filter((option) => !option.is_other).map((option) => option.value))
  return values.filter((value) => !listed.has(value))
}

const formatTime = (value: string) =>
  new Intl.DateTimeFormat("en-US", {
    month: "2-digit",
    day: "2-digit",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(value))

function submittedLine(response: FormResponse) {
  const started = formatTime(response.create_time)
  const submitted = formatTime(response.last_submitted_time)
  return started === submitted ? `Submitted ${submitted}` : `Started ${started} · Last submitted ${submitted}`
}

function NoAnswer() {
  return <span className="italic text-gray-400">No answer</span>
}

function Marker({ checkbox, chosen }: { checkbox: boolean; chosen: boolean }) {
  const Icon = checkbox ? (chosen ? SquareCheck : Square) : chosen ? CircleDot : Circle
  return <Icon className={cn("h-4 w-4 shrink-0", chosen ? "text-primary" : "text-gray-300")} />
}

function TextValue({ label, value }: { label?: string; value?: string }) {
  return (
    <div className="mt-3">
      {label && <p className="text-xs text-gray-500">{label}</p>}
      <p className="border-b border-gray-200 pb-1 text-sm text-gray-900 whitespace-pre-wrap break-words">
        {value || <NoAnswer />}
      </p>
    </div>
  )
}

function ChoiceAnswer({ config, values }: { config: Config; values: string[] }) {
  if (config.type === "drop_down") {
    return (
      <div className="mt-3 inline-flex min-w-[12rem] items-center justify-between gap-4 rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900">
        {values[0] ?? <NoAnswer />}
        <ChevronDown className="h-4 w-4 text-gray-400" />
      </div>
    )
  }
  const options: Config[] = Array.isArray(config.options) ? config.options : []
  const others = unmatched(options, values)
  const hasOther = options.some((option) => option.is_other)
  const checkbox = config.type === "checkbox"
  return (
    <ul className="mt-3 space-y-2 text-sm">
      {options.map((option, index) => {
        const chosen = option.is_other ? others.length > 0 : values.includes(option.value)
        return (
          <li key={index} className="flex items-center gap-2">
            <Marker checkbox={checkbox} chosen={chosen} />
            <span className={chosen ? "text-gray-900" : "text-gray-500"}>
              {option.is_other ? (chosen ? `Other: ${others.join(", ")}` : "Other") : option.value}
            </span>
          </li>
        )
      })}
      {/* Without an "Other" option, an answer that matches none still shows. */}
      {!hasOther && others.map((value) => (
        <li key={`answer-${value}`} className="flex items-center gap-2">
          <Marker checkbox={checkbox} chosen />
          <span className="text-gray-900">{value}</span>
        </li>
      ))}
    </ul>
  )
}

function ScaleAnswer({ config, value }: { config: Config; value?: string }) {
  const steps = markers(config.low, config.high)
  if (steps === null) return <TextValue value={value} />
  return (
    <div className="mt-3 flex flex-wrap items-end gap-x-4 gap-y-2 text-sm text-gray-600">
      {config.low_label && <span>{config.low_label}</span>}
      {steps.map((step) => (
        <div key={step} className="flex flex-col items-center gap-1">
          <span>{step}</span>
          <Marker checkbox={false} chosen={value === String(step)} />
        </div>
      ))}
      {config.high_label && <span>{config.high_label}</span>}
    </div>
  )
}

function RatingAnswer({ config, value }: { config: Config; value?: string }) {
  const level = config.rating_scale_level
  const steps = markers(1, level)
  if (steps === null) return <TextValue value={value && `${value} of ${level}`} />
  const Icon = RATING_ICONS[config.icon_type] ?? Star
  const rating = Number(value ?? 0)
  return (
    <div className="mt-3 flex gap-1" role="img" aria-label={value ? `Rated ${value} of ${level}` : "No answer"}>
      {steps.map((step) => (
        <Icon key={step} className={cn("h-5 w-5", step <= rating ? "fill-current text-amber-500" : "text-gray-300")} />
      ))}
    </div>
  )
}

function FilesAnswer({ files }: { files: FileAnswer[] }) {
  if (files.length === 0) return <TextValue />
  return (
    <ul className="mt-3 flex flex-wrap gap-2">
      {files.map((file) => (
        <li
          key={file.file_id}
          title={file.mime_type}
          className="inline-flex items-center gap-1.5 rounded-md border border-gray-200 px-2 py-1 text-sm text-gray-700"
        >
          <Paperclip className="h-3.5 w-3.5 text-gray-400" />
          {file.file_name}
        </li>
      ))}
    </ul>
  )
}

function GridAnswer({ item, answers }: { item: FormItem; answers: Record<string, Answer> }) {
  const columns: Config = item.config.grid?.columns ?? {}
  const options: Config[] = Array.isArray(columns.options) ? columns.options : []
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="text-sm">
        <thead>
          <tr>
            <td />
            {options.map((option, index) => (
              <th key={index} className="px-3 pb-2 text-center font-normal text-gray-500">
                {option.value}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {item.questions.map((row) => {
            const values = valuesOf(answers[row.question_id])
            const others = unmatched(options, values)
            return (
              <tr key={row.question_id}>
                <th scope="row" className="py-1.5 pr-4 text-left font-normal text-gray-900">
                  {row.config.title}
                  {row.required && <span className="ml-1 text-red-500">*</span>}
                  {others.length > 0 && <span className="ml-2 text-gray-500">({others.join(", ")})</span>}
                </th>
                {options.map((option, index) => (
                  <td key={index} className="px-3 py-1.5">
                    <div className="flex justify-center">
                      <Marker checkbox={columns.type === "checkbox"} chosen={values.includes(option.value)} />
                    </div>
                  </td>
                ))}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function QuestionAnswer({ question, answer }: { question: FormQuestion; answer?: Answer }) {
  const { config } = question
  const values = valuesOf(answer)
  switch (question.kind) {
    case "choice":
      return <ChoiceAnswer config={config} values={values} />
    case "scale":
      return <ScaleAnswer config={config} value={values[0]} />
    case "rating":
      return <RatingAnswer config={config} value={values[0]} />
    case "date":
      return <TextValue label="Date" value={values[0]} />
    case "time":
      return <TextValue label={config.duration ? "Duration" : "Time"} value={values[0]} />
    case "file_upload":
      return <FilesAnswer files={answer?.file_upload_answers?.answers ?? []} />
    default:
      return <TextValue value={values.join(", ")} />
  }
}

interface ItemAnswerProps {
  item: FormItem
  number?: number
  answers: Record<string, Answer>
}

function ItemAnswer({ item, number, answers }: ItemAnswerProps) {
  const question = item.kind === "question" ? item.questions[0] : undefined
  const section = item.kind === "page_break"
  if (number === undefined && !item.title && !item.description) return null
  return (
    <li className={cn("px-4 py-5 sm:px-6", section && "bg-gray-50")}>
      <p className={cn("text-sm text-gray-900", section ? "font-semibold" : "font-medium")}>
        {number !== undefined && <span className="mr-2 text-gray-500">{number}.</span>}
        {item.title || (number !== undefined && <span className="italic text-gray-500">Untitled</span>)}
        {question?.required && <span className="ml-1 text-red-500">*</span>}
      </p>
      {item.description && (
        <p className="mt-1 whitespace-pre-wrap text-sm text-gray-600">{item.description}</p>
      )}
      {item.kind === "question_group" ? (
        <GridAnswer item={item} answers={answers} />
      ) : (
        question && <QuestionAnswer question={question} answer={answers[question.question_id]} />
      )}
    </li>
  )
}

function StatusBadge({ status }: { status: Status }) {
  const badge = STATUS_BADGES[status] ?? STATUS_BADGES.not_started
  return (
    <span className={cn("inline-flex shrink-0 items-center rounded-md border px-2 py-1 text-xs font-medium", badge.className)}>
      {badge.label}
    </span>
  )
}

export default function FormResponses() {
  const { record } = useRecordDetail()
  const apiUrl = `/api/forms/${String(record.id)}/responses/`
  const [page, setPage] = useState(1)
  const [data, setData] = useState<ResponsePage | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let ignore = false
    setLoading(true)
    setError(null)
    fetch(`${apiUrl}?page=${page}`)
      .then((response) => (response.ok ? response.json() : Promise.reject(response.status)))
      .then((next: ResponsePage) => {
        if (!ignore) setData(next)
      })
      .catch(() => {
        if (!ignore) setError("Couldn't load the responses.")
      })
      .finally(() => {
        if (!ignore) setLoading(false)
      })
    return () => {
      ignore = true
    }
  }, [apiUrl, page])

  const total = data?.total ?? 0
  const response = data?.response ?? null
  const items = data?.form.items ?? []
  const numbers = new Map(
    items
      .filter((item) => item.kind === "question" || item.kind === "question_group")
      .map((item, index): [string, number] => [item.item_id, index + 1])
  )

  return (
    <div className="bg-white shadow sm:rounded-lg mb-6">
      <div className="px-4 py-5 sm:px-6 flex justify-between items-center gap-4">
        <h3 className="text-lg font-medium leading-6 text-gray-900">
          {data ? `${total} ${total === 1 ? "response" : "responses"}` : "Responses"}
        </h3>
        {data && total > 0 && (
          <div className="flex items-center gap-1">
            <Button
              size="icon"
              variant="ghost"
              aria-label="Previous response"
              disabled={loading || data.page <= 1}
              onClick={() => setPage(data.page - 1)}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="text-sm tabular-nums text-gray-700">
              {data.page} of {total}
            </span>
            <Button
              size="icon"
              variant="ghost"
              aria-label="Next response"
              disabled={loading || data.page >= total}
              onClick={() => setPage(data.page + 1)}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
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
        {data === null ? (
          !error && <p className="px-4 py-5 sm:px-6 text-sm text-gray-500">Loading responses…</p>
        ) : response === null ? (
          <p className="px-4 py-5 sm:px-6 text-sm text-gray-500">No responses yet.</p>
        ) : (
          <div className={cn(loading && "opacity-60")}>
            <div className="flex items-center justify-between gap-4 bg-gray-50 px-4 py-3 sm:px-6">
              <span className="truncate text-sm font-medium text-gray-900">
                {response.respondent_email ?? <span className="italic text-gray-500">Unknown respondent</span>}
              </span>
              <StatusBadge status={response.status} />
            </div>
            <ol className="divide-y divide-gray-200 border-t border-gray-200">
              {items.map((item) => (
                <ItemAnswer
                  key={item.item_id}
                  item={item}
                  number={numbers.get(item.item_id)}
                  answers={response.answers}
                />
              ))}
            </ol>
            <p className="border-t border-gray-200 px-4 py-3 sm:px-6 text-right text-xs italic text-gray-500">
              {submittedLine(response)}
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
