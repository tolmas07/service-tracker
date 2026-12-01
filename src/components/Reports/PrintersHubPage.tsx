import { useState } from 'react';
import { Droplets, Printer } from 'lucide-react';
import { SuppliesPage } from './SuppliesPage';
import { PrintReportPage } from './PrintReportPage';

interface PrintersHubPageProps {
  initialTab?: 'supplies' | 'prints';
}

export function PrintersHubPage({ initialTab = 'supplies' }: PrintersHubPageProps) {
  const [tab, setTab] = useState<'supplies' | 'prints'>(initialTab);

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-gray-50">
      {/* Compact segmented switcher */}
      <div className="bg-white border-b border-gray-200 px-4 py-2 shrink-0">
        <div className="max-w-4xl mx-auto flex bg-gray-100 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setTab('supplies')}
            className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              tab === 'supplies'
                ? 'bg-white text-blue-700 shadow-sm'
                : 'text-gray-500 hover:text-gray-800'
            }`}
          >
            <Droplets size={14} />
            Ленты и плёнка
          </button>
          <button
            type="button"
            onClick={() => setTab('prints')}
            className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              tab === 'prints'
                ? 'bg-white text-blue-700 shadow-sm'
                : 'text-gray-500 hover:text-gray-800'
            }`}
          >
            <Printer size={14} />
            Статистика печати
          </button>
        </div>
      </div>

      {tab === 'supplies' ? <SuppliesPage /> : <PrintReportPage />}
    </div>
  );
}
