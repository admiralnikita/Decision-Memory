import React from "react";
import { useI18n } from "../decision-memory/i18n";

type DataTableProps = {
  columns: string[];
  rows: Array<Array<React.ReactNode>>;
};

export function DataTable({ columns, rows }: DataTableProps) {
  const { t } = useI18n();
  return (
    <div className="dm-table">
      <div className="dm-table-header">
        {columns.map((col) => (
          <div key={col} className="dm-table-cell dm-table-head">
            {col}
          </div>
        ))}
      </div>
      {rows.length ? (
        rows.map((row, rowIndex) => (
          <div key={`row-${rowIndex}`} className="dm-table-row">
            {row.map((cell, idx) => (
              <div key={`cell-${rowIndex}-${idx}`} className="dm-table-cell">
                {cell}
              </div>
            ))}
          </div>
        ))
      ) : (
        <div className="dm-table-empty">{t("table.empty")}</div>
      )}
    </div>
  );
}
