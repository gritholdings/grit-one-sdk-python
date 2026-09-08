import AppLayout from "@/components/app-layout"

interface ReportSectionRow {
  account: string
  amount: number
}

interface ReportSection {
  name: string
  rows: ReportSectionRow[]
  total: number
}

interface TrialBalanceRow {
  account: string
  debit: number
  credit: number
}

interface ReportPayload {
  report: string
  accountingMethod: string
  startDate?: string
  endDate?: string
  asOf?: string
  sections?: ReportSection[]
  rows?: TrialBalanceRow[]
}

interface SummaryItem {
  label: string
  amount: number
}

interface AccountingReportProps {
  title: string
  payload?: ReportPayload | null
  summary?: SummaryItem[]
  error?: string
  appConfigurations?: string | Record<string, any>
}

function capitalize(value: string) {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : value
}

function formatCents(cents: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(cents / 100)
}

export default function AccountingReport({
  title,
  payload,
  summary = [],
  error,
  appConfigurations,
}: AccountingReportProps) {
  return (
    <AppLayout title={title} appConfigurations={appConfigurations}>
      <div className="mx-auto w-full max-w-3xl">
        <h1 className="mb-1 text-2xl font-semibold">{title}</h1>
        {error || !payload ? (
          <p className="mt-4 text-red-600">{error || "Report unavailable."}</p>
        ) : (
          <>
            <p className="mb-6 text-sm text-muted-foreground">
              {payload.asOf
                ? `As of ${payload.asOf}`
                : `${payload.startDate} – ${payload.endDate}`}
              {" · "}
              {capitalize(payload.accountingMethod)} basis
            </p>
            {payload.sections ? (
              payload.sections.map((section) => (
                <div key={section.name}>
                  <h2 className="mt-6 mb-2 text-lg font-medium">
                    {section.name}
                  </h2>
                  <table className="w-full text-sm">
                    <tbody>
                      {section.rows.length === 0 ? (
                        <tr>
                          <td className="py-1.5 text-muted-foreground" colSpan={2}>
                            No activity
                          </td>
                        </tr>
                      ) : (
                        section.rows.map((row, index) => (
                          <tr key={index} className="border-b border-gray-100">
                            <td className="py-1.5">{row.account}</td>
                            <td className="py-1.5 text-right tabular-nums">
                              {formatCents(row.amount)}
                            </td>
                          </tr>
                        ))
                      )}
                      <tr className="border-t border-gray-300 font-medium">
                        <td className="py-1.5">Total {section.name}</td>
                        <td className="py-1.5 text-right tabular-nums">
                          {formatCents(section.total)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              ))
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-300 text-left">
                    <th className="py-1.5 font-medium">Account</th>
                    <th className="py-1.5 text-right font-medium">Debit</th>
                    <th className="py-1.5 text-right font-medium">Credit</th>
                  </tr>
                </thead>
                <tbody>
                  {(payload.rows || []).length === 0 ? (
                    <tr>
                      <td className="py-1.5 text-muted-foreground" colSpan={3}>
                        No activity
                      </td>
                    </tr>
                  ) : (
                    (payload.rows || []).map((row, index) => (
                      <tr key={index} className="border-b border-gray-100">
                        <td className="py-1.5">{row.account}</td>
                        <td className="py-1.5 text-right tabular-nums">
                          {formatCents(row.debit)}
                        </td>
                        <td className="py-1.5 text-right tabular-nums">
                          {formatCents(row.credit)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}
            <table className="mt-8 w-full border-t-2 border-gray-300 text-sm">
              <tbody>
                {summary.map((item) => (
                  <tr key={item.label}>
                    <td className="py-1.5 font-medium">{item.label}</td>
                    <td className="py-1.5 text-right font-medium tabular-nums">
                      {formatCents(item.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </div>
    </AppLayout>
  )
}
