import { useCallback, useState } from 'react';
import type { AppEdge, AppNode, DataTableData, DiagramFile, GanttData } from './types';

/** The dialog that is open, if any, and what each one works on. */
export function useDialogs() {
  const [showDdl, setShowDdl] = useState(false);
  const closeDdl = useCallback(() => setShowDdl(false), []);
  /** The diagram as it is when the dialog opens. */
  const [comparing, setComparing] = useState<DiagramFile | null>(null);
  const closeCompare = useCallback(() => setComparing(null), []);
  const [showMermaid, setShowMermaid] = useState(false);
  const closeMermaid = useCallback(() => setShowMermaid(false), []);
  const [showImport, setShowImport] = useState(false);
  const closeImport = useCallback(() => setShowImport(false), []);
  const [showNew, setShowNew] = useState(false);
  const closeNew = useCallback(() => setShowNew(false), []);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const closeShortcuts = useCallback(() => setShowShortcuts(false), []);
  const [showRecent, setShowRecent] = useState(false);
  const closeRecent = useCallback(() => setShowRecent(false), []);
  const [showImage, setShowImage] = useState(false);
  const closeImage = useCallback(() => setShowImage(false), []);
  /** The data table being edited; without `id` it is a new one. */
  const [editingTable, setEditingTable] = useState<{ id?: string; data: DataTableData } | null>(null);
  const closeTable = useCallback(() => setEditingTable(null), []);
  /** The work plan being edited. */
  const [editingPlan, setEditingPlan] = useState<{ id: string; data: GanttData } | null>(null);
  const closePlan = useCallback(() => setEditingPlan(null), []);
  /** The diagram to export and what was selected, while the export dialog is open. */
  const [exporting, setExporting] = useState<{ file: DiagramFile; selectedIds: Set<string> } | null>(null);
  /** The diagram as it was before trying arrangements, while that dialog is open. */
  const [organizing, setOrganizing] = useState<{ nodes: AppNode[]; edges: AppEdge[] } | null>(null);
  const anyOpen = showDdl || showMermaid || comparing !== null || showImport || showNew || showShortcuts || showRecent || showImage || editingTable !== null || editingPlan !== null || exporting !== null || organizing !== null;
  return {
    anyOpen,
    showDdl, setShowDdl, closeDdl,
    comparing, setComparing, closeCompare,
    showMermaid, setShowMermaid, closeMermaid,
    showImport, setShowImport, closeImport,
    showNew, setShowNew, closeNew,
    showShortcuts, setShowShortcuts, closeShortcuts,
    showRecent, setShowRecent, closeRecent,
    showImage, setShowImage, closeImage,
    editingTable, setEditingTable, closeTable,
    editingPlan, setEditingPlan, closePlan,
    exporting, setExporting,
    organizing, setOrganizing,
  };
}
