import React from 'react';

export const TableContainer: React.FC<{children: React.ReactNode; className?: string}> = ({
  children,
  className = '',
}) => (
  <div className={`overflow-x-auto rounded-xl border border-zinc-200 bg-white ${className}`.trim()}>
    {children}
  </div>
);

export const Table: React.FC<React.TableHTMLAttributes<HTMLTableElement>> = ({
  className = '',
  children,
  ...rest
}) => (
  <table className={`w-full border-collapse text-left text-sm ${className}`.trim()} {...rest}>
    {children}
  </table>
);

export const Th: React.FC<React.ThHTMLAttributes<HTMLTableCellElement>> = ({
  className = '',
  children,
  ...rest
}) => (
  <th
    className={`border-b border-zinc-200 bg-zinc-50 px-3 py-2.5 text-xs font-extrabold uppercase tracking-wide text-zinc-600 ${className}`.trim()}
    {...rest}
  >
    {children}
  </th>
);

export const Td: React.FC<React.TdHTMLAttributes<HTMLTableCellElement>> = ({
  className = '',
  children,
  ...rest
}) => (
  <td className={`border-b border-zinc-100 px-3 py-2.5 text-sm text-zinc-900 ${className}`.trim()} {...rest}>
    {children}
  </td>
);
