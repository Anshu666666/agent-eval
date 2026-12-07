"use client"

import * as React from "react"
import {
  columnFilteringFeature,
  columnVisibilityFeature,
  createColumnHelper,
  createFilteredRowModel,
  createPaginatedRowModel,
  createSortedRowModel,
  filterFn_includesString,
  globalFilteringFeature,
  rowPaginationFeature,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_text,
  tableFeatures,
  useTable,
} from "@tanstack/react-table"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ButtonGroup } from "@/components/ui/button-group"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { fetchTablePreview } from "@/lib/backend"
import { getSandboxTablePreview } from "@/lib/showcase-data"
import type { BackendMode, TableMeta, TablePreview } from "@/lib/types"
import {
  ArrowUpDownIcon,
  ChevronDownIcon,
  Columns3Icon,
  DatabaseIcon,
  FileCode2Icon,
  SparklesIcon,
  Table2Icon,
  XIcon,
} from "lucide-react"

type RowRecord = Record<string, string | number | null>

const dataTableFeatures = tableFeatures({
  columnFilteringFeature,
  globalFilteringFeature,
  columnVisibilityFeature,
  rowPaginationFeature,
  rowSortingFeature,
  filteredRowModel: createFilteredRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
  sortedRowModel: createSortedRowModel(),
  filterFns: {
    includesString: filterFn_includesString,
  },
  sortFns: {
    alphanumeric: sortFn_alphanumeric,
    text: sortFn_text,
  },
})

const columnHelper = createColumnHelper<typeof dataTableFeatures, RowRecord>()

const SEMANTIC_RULES = [
  {
    id: "revenue",
    title: "Revenue / GMV Formula",
    formula:
      "SUM(order_items.price) WHERE order_status NOT IN ('canceled', 'unavailable')",
    notes:
      "Never compute revenue from order_payments.payment_value in a direct join with order_items because multi-payment orders multiply item prices (fan-out bug).",
  },
  {
    id: "payments",
    title: "Order Payments (1:N Fan-Out Guardrail)",
    formula:
      "Pre-aggregate order_payments by order_id in a CTE before joining orders or order_items",
    notes:
      "Customers frequently split purchases across vouchers + credit cards, creating multiple rows per order_id.",
  },
  {
    id: "reviews",
    title: "Customer Satisfaction & Review Scores",
    formula:
      "Pre-aggregate order_reviews by order_id (AVG(review_score)) before joining line items",
    notes:
      "Direct item x review joins distort category rating averages toward multi-item orders.",
  },
  {
    id: "unavailable",
    title: "Out-of-Schema Constraints (Tier D)",
    formula: "No cost, wholesale margin, or inventory count columns exist",
    notes:
      "Agent must abstain and explicitly notify the user when asked for profit margin or COGS.",
  },
]

const TABLE_ACCENTS = [
  "border-sky-500/25 bg-sky-500/10 text-sky-600 dark:text-sky-400",
  "border-teal-500/25 bg-teal-500/10 text-teal-600 dark:text-teal-400",
  "border-blue-500/25 bg-blue-500/10 text-blue-600 dark:text-blue-400",
  "border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  "border-amber-500/25 bg-amber-500/10 text-amber-600 dark:text-amber-400",
]

interface DataExplorerProps {
  tables: TableMeta[]
  selectedTableName: string
  onSelectTable: (name: string) => void
  onAskAboutTable: (tableName: string) => void
  mode: BackendMode
}

export function DataExplorer({
  tables,
  selectedTableName,
  onSelectTable,
  onAskAboutTable,
  mode,
}: DataExplorerProps) {
  const [preview, setPreview] = React.useState<TablePreview | null>(null)
  const [loadedKey, setLoadedKey] = React.useState("")
  const [globalFilter, setGlobalFilter] = React.useState("")

  const activeTable = selectedTableName
  const targetKey = activeTable ? `${mode}:${activeTable}` : ""
  const loading = Boolean(activeTable) && loadedKey !== targetKey

  React.useEffect(() => {
    if (!activeTable) return
    let cancelled = false

    const load = async () => {
      try {
        const result =
          mode === "live"
            ? await fetchTablePreview(activeTable, 50)
            : getSandboxTablePreview(activeTable)
        if (!cancelled) setPreview(result)
      } catch {
        if (!cancelled) setPreview(getSandboxTablePreview(activeTable))
      } finally {
        if (!cancelled) setLoadedKey(targetKey)
      }
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [activeTable, mode, targetKey])

  const tableData = React.useMemo<RowRecord[]>(() => {
    if (!preview) return []
    return preview.rows.map((row) => {
      const record: RowRecord = {}
      preview.columns.forEach((col, idx) => {
        const val = row[idx]
        if (val === null || val === undefined) {
          record[col.name] = null
        } else if (typeof val === "number" || typeof val === "string") {
          record[col.name] = val
        } else {
          record[col.name] = String(val)
        }
      })
      return record
    })
  }, [preview])

  const columns = React.useMemo(() => {
    if (!preview) return []
    return preview.columns.map((col) =>
      columnHelper.accessor((row): unknown => row[col.name], {
        id: col.name,
        header: ({ column }) => (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className="-ml-2 font-mono text-xs font-medium"
            onClick={() =>
              column.toggleSorting(column.getIsSorted() === "asc")
            }
          >
            <span>{col.name}</span>
            <ArrowUpDownIcon data-icon="inline-end" />
          </Button>
        ),
        cell: (info) => {
          const val = info.getValue()
          if (val === null || val === undefined) {
            return <span className="text-muted-foreground">NULL</span>
          }
          return (
            <span className="font-mono text-xs tabular-nums">
              {String(val)}
            </span>
          )
        },
        sortFn:
          col.type.includes("INT") || col.type.includes("DOUBLE")
            ? "alphanumeric"
            : "text",
      })
    )
  }, [preview])

  const table = useTable(
    {
      features: dataTableFeatures,
      data: tableData,
      columns,
      globalFilterFn: "includesString",
      state: {
        globalFilter,
      },
      onGlobalFilterChange: setGlobalFilter,
      initialState: {
        pagination: {
          pageIndex: 0,
          pageSize: 10,
        },
      },
    },
    (state) => ({
      sorting: state.sorting,
      columnVisibility: state.columnVisibility,
      globalFilter: state.globalFilter,
      pagination: state.pagination,
    })
  )

  const currentMeta = tables.find((t) => t.name === activeTable)

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <DatabaseIcon className="size-4 text-sky-600 dark:text-sky-400" />
            <h2 className="text-base font-semibold tracking-tight">
              Olist DuckDB Warehouse Explorer
            </h2>
          </div>
          <p className="text-xs text-muted-foreground">
            Click any table card below to expand its live rows, column types, sorting, and search filter.
          </p>
        </div>

        {activeTable && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onAskAboutTable(activeTable)}
          >
            <SparklesIcon
              data-icon="inline-start"
              className="text-amber-500 dark:text-amber-400"
            />
            <span>Query {activeTable} in Chat</span>
          </Button>
        )}
      </div>

      {/* Warehouse Summary Banner */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="flex items-center justify-between rounded-xl border bg-gradient-to-br from-sky-500/8 via-background to-background p-4 shadow-xs">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Olist Tables
            </p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-foreground">
              {tables.length}
            </p>
          </div>
          <span className="inline-flex size-10 items-center justify-center rounded-xl border border-sky-500/30 bg-sky-500/10 text-sky-600 dark:text-sky-400">
            <DatabaseIcon className="size-5" />
          </span>
        </div>

        <div className="flex items-center justify-between rounded-xl border bg-gradient-to-br from-emerald-500/8 via-background to-background p-4 shadow-xs">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Total Warehouse Rows
            </p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-foreground">
              {tables.reduce((sum, t) => sum + t.row_count, 0).toLocaleString()}
            </p>
          </div>
          <span className="inline-flex size-10 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <Table2Icon className="size-5" />
          </span>
        </div>

        <div className="flex items-center justify-between rounded-xl border bg-gradient-to-br from-amber-500/8 via-background to-background p-4 shadow-xs">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Total Schema Columns
            </p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-foreground">
              {tables.reduce((sum, t) => sum + t.columns.length, 0)}
            </p>
          </div>
          <span className="inline-flex size-10 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400">
            <Columns3Icon className="size-5" />
          </span>
        </div>
      </div>

      {/* Dataset Table Cards Grid */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {(() => {
          const maxRows = Math.max(...tables.map((t) => t.row_count), 1)
          return tables.map((tbl, idx) => {
            const isExpanded = tbl.name === activeTable
            const accent = TABLE_ACCENTS[idx % TABLE_ACCENTS.length]
            const volumePct = Math.max(6, Math.round((tbl.row_count / maxRows) * 100))
            return (
              <button
                key={tbl.name}
                type="button"
                onClick={() => {
                  setGlobalFilter("")
                  onSelectTable(isExpanded ? "" : tbl.name)
                }}
                aria-expanded={isExpanded}
                className={`group relative flex flex-col justify-between gap-3 overflow-hidden rounded-xl border p-3.5 text-left transition-all ${
                  isExpanded
                    ? "border-blue-500/60 bg-blue-500/8 ring-2 ring-blue-500/20 shadow-sm dark:bg-blue-500/10"
                    : "border-border bg-card hover:-translate-y-0.5 hover:border-blue-500/40 hover:bg-muted/40 hover:shadow-sm"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span
                    className={`inline-flex size-8 items-center justify-center rounded-lg border ${accent}`}
                  >
                    <Table2Icon className="size-4" />
                  </span>
                  <ChevronDownIcon
                    className={`size-4 text-muted-foreground transition-transform ${
                      isExpanded
                        ? "rotate-180 text-blue-600 dark:text-blue-400"
                        : "group-hover:text-foreground"
                    }`}
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="font-mono text-xs font-semibold tracking-tight break-all text-foreground">
                    {tbl.name}
                  </span>
                  <div className="flex flex-wrap items-center gap-1">
                    <Badge
                      variant="outline"
                      className="h-4 border-border/80 bg-background/70 px-1.5 font-mono text-[10px] tabular-nums"
                    >
                      {tbl.row_count.toLocaleString()} rows
                    </Badge>
                    <Badge
                      variant="outline"
                      className="h-4 border-border/80 bg-background/70 px-1.5 font-mono text-[10px] tabular-nums"
                    >
                      {tbl.columns.length} cols
                    </Badge>
                  </div>
                </div>

                {/* Relative row-volume bar */}
                <div className="space-y-1">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className={`h-full rounded-full transition-all ${
                        isExpanded ? "bg-blue-500" : "bg-primary/50 group-hover:bg-primary/80"
                      }`}
                      style={{ width: `${volumePct}%` }}
                    />
                  </div>
                </div>
              </button>
            )
          })
        })()}
      </div>

      {activeTable && (
        <Card>
          <CardHeader className="border-b">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-col gap-0.5">
                <div className="flex items-center gap-2">
                  <CardTitle className="font-mono text-sm">
                    {activeTable}
                  </CardTitle>
                  {currentMeta && (
                    <Badge variant="outline" className="text-xs tabular-nums">
                      {currentMeta.row_count.toLocaleString()} total rows ·{" "}
                      {currentMeta.columns.length} columns
                    </Badge>
                  )}
                </div>
                <CardDescription>
                  Interactive client-side filter, column sorting, and pagination over sample rows
                </CardDescription>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Input
                  value={globalFilter}
                  onChange={(e) => setGlobalFilter(e.target.value)}
                  placeholder="Filter rows across columns…"
                  className="h-8 w-56 text-xs"
                />

                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <Button type="button" variant="outline" size="sm" />
                    }
                  >
                    <Columns3Icon data-icon="inline-start" />
                    <span>Columns</span>
                    <ChevronDownIcon data-icon="inline-end" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-56">
                    <DropdownMenuGroup>
                      <DropdownMenuLabel>Toggle Columns</DropdownMenuLabel>
                      <DropdownMenuSeparator />
                      {table
                        .getAllColumns()
                        .filter((col) => col.getCanHide())
                        .map((col) => (
                          <DropdownMenuCheckboxItem
                            key={col.id}
                            checked={col.getIsVisible()}
                            onCheckedChange={(checked) =>
                              col.toggleVisibility(Boolean(checked))
                            }
                            className="font-mono text-xs"
                          >
                            {col.id}
                          </DropdownMenuCheckboxItem>
                        ))}
                    </DropdownMenuGroup>
                  </DropdownMenuContent>
                </DropdownMenu>

                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => onSelectTable("")}
                  aria-label={`Collapse ${activeTable}`}
                >
                  <XIcon />
                </Button>
              </div>
            </div>
          </CardHeader>

        <CardContent className="flex flex-col gap-4 pt-4">
          {loading ? (
            <div className="flex flex-col gap-2">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
          ) : table.getRowModel().rows.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <DatabaseIcon />
                </EmptyMedia>
                <EmptyTitle>No rows match your filter</EmptyTitle>
                <EmptyDescription>
                  Clear the search filter or choose another Olist table above.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <div className="overflow-hidden rounded-lg border">
              <Table>
                <TableHeader className="bg-muted/70">
                  {table.getHeaderGroups().map((headerGroup) => (
                    <TableRow key={headerGroup.id}>
                      {headerGroup.headers.map((header) => (
                        <TableHead key={header.id}>
                          {header.isPlaceholder ? null : (
                            <table.FlexRender header={header} />
                          )}
                        </TableHead>
                      ))}
                    </TableRow>
                  ))}
                </TableHeader>
                <TableBody>
                  {table.getRowModel().rows.map((row) => (
                    <TableRow key={row.id}>
                      {row.getVisibleCells().map((cell) => (
                        <TableCell key={cell.id}>
                          <table.FlexRender cell={cell} />
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="tabular-nums">
              Page {table.state.pagination.pageIndex + 1} of{" "}
              {Math.max(1, table.getPageCount())} (
              {table.getFilteredRowModel().rows.length} filtered rows)
            </span>
            <ButtonGroup>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!table.getCanPreviousPage()}
                onClick={() => table.previousPage()}
              >
                Previous
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!table.getCanNextPage()}
                onClick={() => table.nextPage()}
              >
                Next
              </Button>
            </ButtonGroup>
          </div>
        </CardContent>
      </Card>
      )}

      {/* Semantic Layer Contract Accordion (collapsed by default) */}
      <Card>
        <CardHeader className="border-b">
          <div className="flex items-center gap-2">
            <FileCode2Icon className="size-4 text-teal-600 dark:text-teal-400" />
            <CardTitle>Semantic Layer Guardrails (metrics.yaml)</CardTitle>
          </div>
          <CardDescription>
            Domain contracts automatically injected when Semantic Layer ablation is enabled
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-2">
          <Accordion multiple defaultValue={[]}>
            {SEMANTIC_RULES.map((rule) => (
              <AccordionItem key={rule.id} value={rule.id}>
                <AccordionTrigger>{rule.title}</AccordionTrigger>
                <AccordionContent className="flex flex-col gap-2">
                  <div className="rounded-md bg-muted px-2.5 py-1.5 font-mono text-xs text-foreground">
                    {rule.formula}
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {rule.notes}
                  </p>
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </CardContent>
      </Card>
    </div>
  )
}
