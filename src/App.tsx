import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Background, BackgroundVariant, ConnectionMode, MiniMap, Panel, ReactFlow, ReactFlowProvider, useEdgesState, useNodesState, useReactFlow } from '@xyflow/react';
import TableNodeView from './TableNode';
import RelationEdgeView, { RelationLanesContext, RelationNotationContext, RelationTextsContext } from './RelationEdge';
import { FrameTitlesContext, useTextPlaces } from './useTextPlaces';
import ShapeNodeView from './ShapeNode';
import GanttNodeView from './GanttNode';
import GanttDialog from './GanttDialog';
import ClassNodeView from './ClassNode';
import DataTableNodeView from './DataTableNode';
import DataTableDialog from './DataTableDialog';
import { copyTable, newDataTable } from './dataTable';
import LifelineNodeView from './LifelineNode';
import LinkEdgeView from './LinkEdge';
import MessageEdgeView from './MessageEdge';
import Sidebar from './Sidebar';
import PropertiesPanel from './PropertiesPanel';
import ElementPanel from './ElementPanel';
import { displayNode, isLocked } from './format';
import Legend, { legendItems } from './Legend';
import { convertTables } from './ddl';
import type { Dialect } from './dialects';
import TopBar from './TopBar';
import { useDarkMode } from './colorMode';
import logo from './logo.svg?inline';
import { isDark } from './tableLook';
import ShortcutsDialog from './ShortcutsDialog';
import { useHistory, type Snapshot } from './history';
import TabBar from './TabBar';
import CompareDialog from './CompareDialog';
import DdlDialog from './DdlDialog';
import ExportDialog from './ExportDialog';
import ImageDialog from './ImageDialog';
import OrganizeDialog from './OrganizeDialog';
import RecentDialog from './RecentDialog';
import { getProject } from './projects';
import SearchBox from './SearchBox';
import { LookContext } from './sketch';
import ThemeDialog from './ThemeDialog';
import { canvasVars, themeNode } from './themes';
import { themesFile } from './themeStore';
import ImportDialog from './ImportDialog';
import MermaidDialog from './MermaidDialog';
import { OPEN_EXTENSIONS } from './openers';
import NewDiagramDialog from './NewDiagramDialog';
import { layoutTables, orientEdges, tableSize } from './layout';
import { KIND_INFO } from './diagramKinds';
import type { ImportOptions, ImportResult } from './sqlImport';
import { GRID, elementName, type EditorCore } from './editorCore';
import { editorMenus } from './editorMenus';
import { relationWarning } from './relationWarning';
import { quickStart, sampleStart, type Start } from './start';
import { useClipboard } from './useClipboard';
import { useConnections } from './useConnections';
import { useDialogs } from './useDialogs';
import { useDocuments } from './useDocuments';
import { useElementEdits } from './useElementEdits';
import { useNewElements } from './useNewElements';
import { useNodeDrag } from './useNodeDrag';
import { useOpenProject } from './useOpenProject';
import { useSearch } from './useSearch';
import { useSelection } from './useSelection';
import { useShortcuts } from './useShortcuts';
import { useThemes } from './useThemes';
import { diagramHash, loadFromBrowser, toDiagramFile, downloadText } from './io';
import { isRelation, isTable, type AppEdge, type AppNode, type DataTableData, type DiagramFile, type DiagramKind, type GanttData, type DiagramStyle } from './types';

const nodeTypes = { table: TableNodeView, shape: ShapeNodeView, umlClass: ClassNodeView, lifeline: LifelineNodeView, dataTable: DataTableNodeView, gantt: GanttNodeView };
const edgeTypes = { relation: RelationEdgeView, link: LinkEdgeView, message: MessageEdgeView };
const DELETE_KEYS = ['Delete', 'Backspace'];

function Editor({ start }: { start: Start }) {
  const initial = start.file;
  const [kind, setKind] = useState<DiagramKind>(initial.kind ?? 'er');
  const [nodes, setNodes, onNodesChange] = useNodesState<AppNode>(initial.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<AppEdge>(initial.edges);
  const [style, setStyle] = useState<DiagramStyle>(initial.style);
  const [name, setName] = useState(initial.name);
  const dialogs = useDialogs();
  const { setShowImport, setShowNew, setShowRecent, setShowImage, setShowMermaid, comparing, editingTable, setEditingTable, editingPlan, setEditingPlan, exporting, setExporting, organizing, setOrganizing } = dialogs;
  const { fitView, setViewport, getInternalNode, zoomIn, zoomOut, zoomTo } = useReactFlow<AppNode, AppEdge>();
  const [showLeft, setShowLeft] = useState(true);
  const [showRight, setShowRight] = useState(true);
  const [showMinimap, setShowMinimap] = useState(true);
  const darkMode = useDarkMode();
  // Fit the view once the new elements have been measured (a fixed delay is not enough for big diagrams).
  // Our own node state is checked (not the store): right after a load the store still holds the old diagram.
  const [fitPending, setFitPending] = useState(true);
  const nodesReady = nodes.every((n) => n.measured?.width);
  useEffect(() => {
    if (!fitPending || !nodesReady) return;
    setFitPending(false);
    // An empty diagram has nothing to fit: show it at 100 %.
    if (nodes.length === 0) setViewport({ x: 0, y: 0, zoom: 1 });
    else {
      requestAnimationFrame(() => {
        // Keep the diagram clear of the organize dialog, which covers the right side.
        const canvas = document.querySelector('.canvas')?.getBoundingClientRect();
        const dialog = document.querySelector('.modal.organize')?.getBoundingClientRect();
        const covered = canvas && dialog && dialog.left - canvas.left > 200 ? Math.max(0, canvas.right - dialog.left) : 0;
        fitView({ duration: 300, maxZoom: 1.5, ...(covered ? { padding: { top: '30px', left: '30px', bottom: '30px', right: `${Math.round(covered) + 30}px` } } : {}) });
      });
    }
  }, [fitPending, nodesReady, nodes.length, fitView, setViewport]);

  const open = useOpenProject(start, { name, kind, nodes, edges, style, fitPending, paused: organizing !== null });
  const { storageFailed, project, activeId, tabs, persist, unsaved, shownTabs, fileName } = open;

  // An object, so that saving twice in a row shows the same text for its full time.
  const [notice, setNotice] = useState<{ text: string } | null>(null);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 3000);
    return () => clearTimeout(timer);
  }, [notice]);

  const restore = useCallback(
    (snapshot: Snapshot) => {
      // Keeping the measured sizes avoids the lines blinking until the elements are measured again.
      setNodes((nds) => {
        const measured = new Map(nds.map((n) => [n.id, n.measured]));
        return snapshot.nodes.map((n) => (measured.get(n.id) ? { ...n, measured: measured.get(n.id) } : n));
      });
      setEdges(snapshot.edges);
      if (snapshot.style) setStyle(snapshot.style);
    },
    [setNodes, setEdges],
  );
  const history = useHistory(nodes, edges, restore, style, organizing !== null);
  const { checkpoint } = history;
  const core: EditorCore = { kind, nodes, edges, style, setNodes, setEdges, setStyle, checkpoint, setNotice };

  const tables = useMemo(() => nodes.filter(isTable), [nodes]);
  const dialect = style.dialect ?? 'oracle';
  const legend = useMemo(() => legendItems(nodes), [nodes]);
  const { lanes, texts, titles } = useTextPlaces(nodes, edges, getInternalNode, style);
  // Pointing at a table (or a line), or selecting tables, highlights their lines and fades the rest.
  const [hovered, setHovered] = useState<{ node?: string; edge?: string } | null>(null);
  const displayEdges = useMemo(() => {
    const focusNodes = new Set(nodes.filter((n) => n.selected).map((n) => n.id));
    if (hovered?.node) focusNodes.add(hovered.node);
    const focusEdge = hovered?.edge;
    if (!focusNodes.size && !focusEdge) return edges;
    return edges.map((e) => {
      const related = e.id === focusEdge || e.selected || focusNodes.has(e.source) || focusNodes.has(e.target);
      return { ...e, className: related ? 'related' : 'faded', zIndex: related ? 1 : 0 };
    });
  }, [edges, nodes, hovered]);
  const relationLook = useMemo(
    () => ({ notation: style.relationNotation ?? 'crow', showCardinality: style.showCardinality !== false }),
    [style.relationNotation, style.showCardinality],
  );
  const relations = useMemo(() => edges.filter(isRelation), [edges]);
  const selectedNode = nodes.find((n) => n.selected);
  const selectedEdge = selectedNode ? undefined : edges.find((e) => e.selected);
  const names = useMemo(() => Object.fromEntries(nodes.map((n) => [n.id, elementName(n)])), [nodes]);

  // Double-clicking a line edits its label in place.
  const [labelEditor, setLabelEditor] = useState<{ id: string; value: string; x: number; y: number } | null>(null);
  const onEdgeDoubleClick = useCallback((event: React.MouseEvent, edge: AppEdge) => {
    const canvas = (event.currentTarget as HTMLElement).closest('.canvas')?.getBoundingClientRect();
    if (!canvas) return;
    setLabelEditor({ id: edge.id, value: edge.data?.label ?? '', x: event.clientX - canvas.left, y: event.clientY - canvas.top });
  }, []);
  const commitLabel = () => {
    if (!labelEditor) return;
    const { id, value } = labelEditor;
    setLabelEditor(null);
    checkpoint();
    setEdges((eds) =>
      eds.map((e) => (e.id === id && e.data ? ({ ...e, data: { ...e.data, label: value } } as AppEdge) : e)),
    );
  };

  const search = useSearch(core);
  const { theme, myThemes, listedThemes, editingTheme, setEditingTheme, closeTheme, applyTheme, newTheme, saveTheme, deleteTheme, importThemes, lookToAll, wordPaint } = useThemes(core);
  const edits = useElementEdits(core);
  const { onConnect, onConnectEnd } = useConnections(core, edits.addSelfMessage);
  const { onDragOver, onDrop, addTopicTo, addInCenter } = useNewElements(core);
  const { clipboard, copySelection, paste, duplicate } = useClipboard(core, project);
  const selection = useSelection(core);
  const { deleteSelected, selectAll, formatTools } = selection;
  const { handleNodesChange, onNodeDragStart, onNodeDrag, onNodeDragStop } = useNodeDrag(core, onNodesChange);
  const onShow = () => {
    search.closeSearch();
    setHovered(null);
    setLabelEditor(null);
  };
  const { fileInput, saveFile, loadDiagram, activate, closeTab, openAll, onCreate, onOpenFile, openFile } = useDocuments({ ...core, name, setName, setKind, setFitPending, history, onShow }, open);

  const shownNodes = useMemo(() => nodes.map(displayNode), [nodes]);

  const fit = () => fitView({ duration: 300, maxZoom: 1.5 });

  const actions = {
    undo: history.undo,
    redo: history.redo,
    copySelection,
    paste,
    deleteSelected,
    duplicate,
    selectAll,
    save: () => saveFile(),
    saveAs: () => saveFile(true),
    open: openFile,
    find: search.openSearch,
    fit,
    tabs,
    activate: (id: string) => activate(id),
    addTopic: addTopicTo,
  };
  const dialogOpen = dialogs.anyOpen || editingTheme !== null;
  useShortcuts(actions, dialogOpen);

  /** Adds tables to the diagram (or replaces its content), arranged and in the current theme. */
  const onImport = (result: { nodes: AppNode[]; edges: AppEdge[] } & Partial<Pick<ImportResult, 'updated'>>, mode: ImportOptions['mode'], writtenFor?: Dialect) => {
    checkpoint();
    if (writtenFor && writtenFor !== dialect) setStyle((s) => ({ ...s, dialect: writtenFor }));
    let imported = layoutTables(result.nodes, result.edges, style.fontSize);
    if (theme.id !== 'classic') imported = imported.map((n) => themeNode(n, theme));
    if (mode === 'add' && nodes.length) {
      // Place the imported block to the right of the existing diagram.
      const right = Math.max(...nodes.map((n) => n.position.x + tableSize(n, style.fontSize).width));
      const top = Math.min(...nodes.map((n) => n.position.y));
      imported = imported.map((n) => ({ ...n, position: { x: n.position.x + right + 160, y: n.position.y + top } }));
    }
    const changed = new Map(result.updated?.map((n) => [n.id, n]));
    const allNodes: AppNode[] = mode === 'add' ? [...nodes.map((n) => ({ ...(changed.get(n.id) ?? n), selected: false })), ...imported] : imported;
    const allEdges: AppEdge[] = mode === 'add' ? [...edges, ...result.edges] : result.edges;
    setNodes(allNodes);
    setEdges(orientEdges(allNodes, allEdges, style.fontSize));
    setShowImport(false);
    setFitPending(true);
  };

  /** Writes the types and default values of every table for another database. */
  const changeDialect = (next: Dialect) => {
    checkpoint();
    const converted = convertTables(tables, relations, dialect, next);
    const byId = new Map<string, AppNode>(converted.nodes.map((n) => [n.id, n]));
    setNodes((nds) => nds.map((n) => byId.get(n.id) ?? n));
    setStyle((s) => ({ ...s, dialect: next }));
    if (converted.warnings.length) alert(`Revisa estos campos:\n\n${converted.warnings.slice(0, 15).join('\n')}${converted.warnings.length > 15 ? `\n… y ${converted.warnings.length - 15} más` : ''}`);
  };

  const onMermaidRead = (files: DiagramFile[]) => {
    setShowMermaid(false);
    openAll(files);
  };

  const onImageRead = (file: DiagramFile, mode: 'new' | 'add') => {
    setShowImage(false);
    if (mode === 'add' && file.kind === 'tables') onImport({ nodes: file.nodes, edges: [] }, 'add');
    else if (mode === 'add') onImport({ nodes: file.nodes.filter(isTable), edges: file.edges.filter(isRelation) }, 'add');
    else loadDiagram(file);
  };

  /** Opens the editor ready to paste a table from another program. */
  const importTable = () => setEditingTable({ data: themeNode(newDataTable({ x: 0, y: 0 }), theme).data });
  const onTableSaved = (data: DataTableData) => {
    const id = editingTable?.id;
    setEditingTable(null);
    if (!id) {
      onImport({ nodes: [newDataTable({ x: 0, y: 0 }, data)], edges: [] }, 'add');
      return;
    }
    checkpoint();
    setNodes((nds) => nds.map((n) => (n.id === id && n.type === 'dataTable' ? { ...n, data } : n)));
  };

  const onPlanSaved = (data: GanttData) => {
    const id = editingPlan?.id;
    setEditingPlan(null);
    checkpoint();
    setNodes((nds) => nds.map((n) => (n.id === id && n.type === 'gantt' ? { ...n, data } : n)));
  };

  const onOrganize = () => {
    if (!nodes.length) return;
    checkpoint();
    setHovered(null);
    setOrganizing({ nodes, edges });
  };
  const onOrganizePreview = (previewNodes: AppNode[], previewEdges: AppEdge[]) => {
    const fixed = new Map(nodes.filter(isLocked).map((n) => [n.id, n.position]));
    setNodes(fixed.size ? previewNodes.map((n) => (fixed.has(n.id) ? { ...n, position: fixed.get(n.id)! } : n)) : previewNodes);
    setEdges(previewEdges);
    setFitPending(true);
  };
  const cancelOrganize = useCallback(() => {
    if (!organizing) return;
    setNodes(organizing.nodes);
    setEdges(organizing.edges);
    setOrganizing(null);
    setFitPending(true);
  }, [organizing, setNodes, setEdges]);
  const acceptOrganize = () => {
    setOrganizing(null);
    setFitPending(true);
  };

  /** Shrinks or opens the selected tables, or all of them when none is selected. */
  const setCollapsed = (collapsed: boolean) => {
    checkpoint();
    const some = tables.some((t) => t.selected);
    setNodes((nds) => nds.map((n) => (n.type === 'table' && (n.selected || !some) ? { ...n, data: { ...n.data, collapsed } } : n)));
  };

  const onExport = () => {
    if (!nodes.length) {
      alert('El diagrama está vacío.');
      return;
    }
    const selectedIds = new Set(nodes.filter((n) => n.selected).map((n) => n.id));
    // The picture is taken from the canvas: without selection there are no outlines, resize handles or faded lines.
    setHovered(null);
    setNodes((nds) => nds.map((n) => (n.selected ? { ...n, selected: false } : n)));
    setEdges((eds) => eds.map((e) => (e.selected ? { ...e, selected: false } : e)));
    // The nodes go as they are, with their measured sizes: the picture's area depends on them.
    setExporting({ file: { ...toDiagramFile(name, kind, [], edges, style), nodes }, selectedIds });
  };
  const closeExport = useCallback(() => {
    const ids = exporting?.selectedIds;
    if (ids?.size) setNodes((nds) => nds.map((n) => (ids.has(n.id) ? { ...n, selected: true } : n)));
    setExporting(null);
  }, [exporting, setNodes]);

  const canvasStyle = canvasVars(style, theme) as CSSProperties;
  const look = useMemo(() => ({ rounded: !!style.rounded, sketch: !!style.sketch, theme, fontSize: style.fontSize }), [style.rounded, style.sketch, style.fontSize, theme]);
  const lookTools = { theme, themes: listedThemes, radius: style.rounded ? 12 : 4, onApplyAll: lookToAll, onNewTheme: newTheme };
  // In dark mode a light canvas is drawn dark (see styles.css); a theme that is already dark stays as it is.
  const canvasClass = `canvas${isDark(style.background) ? '' : ' light-canvas'}${style.rounded ? ' look-rounded' : ''}${style.sketch ? ' look-sketch' : ''}${style.shadow ? ' look-shadow' : ''}`;

  // ER tables and relations use their own panel; so does an empty selection in an ER diagram.
  const showErPanel =
    selectedNode?.type === 'table' ||
    (selectedEdge !== undefined && isRelation(selectedEdge)) ||
    (kind === 'er' && !selectedNode && !selectedEdge);

  const selectedCount = nodes.filter((n) => n.selected).length;
  const hasSelection = selectedCount > 0 || edges.some((e) => e.selected);
  const isEr = kind === 'er';
  const anyTableSelected = tables.some((t) => t.selected);
  const targetTables = anyTableSelected ? tables.filter((t) => t.selected) : tables;
  const allCollapsed = targetTables.length > 0 && targetTables.every((t) => t.data.collapsed);
  const openRecent = () => {
    persist();
    setShowRecent(true);
  };
  const toggleStyle = (key: 'showGrid' | 'snapToGrid' | 'showLegend') =>
    setStyle((s) => ({ ...s, [key]: !(s[key] ?? true) }));

  const { menus, tools } = editorMenus({
    kind, style, history, selection, dialogs, fileName, fit, zoomIn, zoomOut, showLeft, setShowLeft, showRight, setShowRight, showMinimap, setShowMinimap, darkMode,
    isEmpty: !nodes.length,
    hasTables: tables.length > 0,
    tabCount: tabs.length,
    selectedCount,
    hasSelection,
    anyTableSelected,
    allCollapsed,
    canPaste: !!clipboard.current,
    resetZoom: () => zoomTo(1, { duration: 200 }),
    openFile, openRecent, saveFile, importTable, onExport, copySelection, paste, duplicate, onOrganize, setCollapsed, toggleStyle,
    closeTab: () => closeTab(activeId),
    compare: () => dialogs.setComparing(toDiagramFile(name, kind, nodes, edges, style)),
    find: search.openSearch,
  });

  return (
    <div className="app">
      <TopBar
        brand={
          <div className="brand-block">
            <img className="brand-logo" src={logo} alt="" />
            <input className="diagram-name" value={name} onChange={(e) => setName(e.target.value)} title="Nombre del diagrama" />
            <span className="kind-badge" title="Tipo de diagrama. Para cambiarlo, crea uno nuevo.">
              {KIND_INFO[kind].label}
            </span>
          </div>
        }
        menus={menus}
        unsaved={
          storageFailed
            ? { text: 'Este navegador no está guardando tus cambios. Haz clic aquí para guardar el archivo.', onClick: () => saveFile() }
            : unsaved
              ? { text: `Cambios sin guardar en ${fileName || 'archivo'}. Haz clic aquí para guardar.`, onClick: () => saveFile() }
              : undefined
        }
        notice={notice?.text}
        tools={tools}
      />
      <TabBar tabs={shownTabs} activeId={activeId} onSelect={activate} onClose={closeTab} onNew={() => setShowNew(true)} />
      <input ref={fileInput} type="file" accept={OPEN_EXTENSIONS.join(',')} hidden onChange={onOpenFile} />

      <div className="workspace">
        {showLeft && <Sidebar kind={kind} style={style} onStyleChange={(p) => setStyle((s) => ({ ...s, ...p }))} onTheme={applyTheme} onAdd={addInCenter}
          myThemes={listedThemes}
          fileTheme={listedThemes.length > myThemes.length ? style.customTheme?.id : undefined}
          onNewTheme={() => newTheme()}
          onEditTheme={(t) => setEditingTheme({ theme: t, isNew: !myThemes.some((own) => own.id === t.id) })}
          onExportThemes={() => downloadText(themesFile(listedThemes), 'temas-er-designer.json', 'application/json')}
          onImportThemes={importThemes}
          onHeaderColorAll={(color) =>
            setNodes((nds) => nds.map((n) => (n.type === 'table' || n.type === 'dataTable' ? ({ ...n, data: { ...n.data, headerColor: color, headerTextColor: '#ffffff' } } as AppNode) : n)))
          }
        />}

        <main className={canvasClass} style={canvasStyle} onDragOver={onDragOver} onDrop={onDrop} onPointerDownCapture={selection.selectGroup}>
          <LookContext.Provider value={look}>
          <RelationNotationContext.Provider value={relationLook}>
          <RelationLanesContext.Provider value={lanes}>
          <RelationTextsContext.Provider value={texts}>
          <FrameTitlesContext.Provider value={titles}>
          <ReactFlow
            nodes={shownNodes}
            edges={displayEdges}
            onSelectionEnd={selection.completeGroups}
            onNodeMouseEnter={(_, node) => setHovered({ node: node.id })}
            onNodeMouseLeave={() => setHovered(null)}
            onEdgeMouseEnter={(_, edge) => setHovered({ edge: edge.id })}
            onEdgeMouseLeave={() => setHovered(null)}
            onNodesChange={handleNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onConnectEnd={onConnectEnd}
            onNodeDragStart={onNodeDragStart}
            onNodeDrag={onNodeDrag}
            onNodeDragStop={onNodeDragStop}
            onNodeDoubleClick={(_, node) => {
              if (node.type === 'dataTable') setEditingTable({ id: node.id, data: node.data });
              else if (node.type === 'gantt') setEditingPlan({ id: node.id, data: node.data });
            }}
            onEdgeDoubleClick={onEdgeDoubleClick}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            connectionMode={ConnectionMode.Loose}
            snapToGrid={style.snapToGrid}
            snapGrid={[GRID, GRID]}
            // An open dialog must not delete what is selected behind it.
            deleteKeyCode={dialogOpen ? null : DELETE_KEYS}
            zoomOnDoubleClick={false}
            forceColorMode="light"
            minZoom={0.02}
            maxZoom={3}
          >
            {style.showGrid && <Background variant={BackgroundVariant.Dots} gap={GRID} />}
            {showMinimap && <MiniMap pannable zoomable />}
            {kind === 'er' && style.showLegend !== false && (
              <Panel position="bottom-center">
                <Legend items={legend} />
              </Panel>
            )}
          </ReactFlow>
          </FrameTitlesContext.Provider>
          </RelationTextsContext.Provider>
          </RelationLanesContext.Provider>
          </RelationNotationContext.Provider>
          </LookContext.Provider>
          {search.searching && !dialogOpen && <SearchBox nodes={nodes} isEr={isEr} onGo={search.goToHit} onClose={search.closeSearch} />}
          {labelEditor && (
            <input
              className="edge-label-editor"
              style={{ left: labelEditor.x, top: labelEditor.y }}
              autoFocus
              value={labelEditor.value}
              placeholder="etiqueta"
              onChange={(e) => setLabelEditor({ ...labelEditor, value: e.target.value })}
              onBlur={commitLabel}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitLabel();
                else if (e.key === 'Escape') setLabelEditor(null);
              }}
            />
          )}
        </main>

        {!showRight ? null : showErPanel ? (
          <PropertiesPanel
            table={selectedNode?.type === 'table' ? selectedNode : undefined}
            relation={selectedEdge && isRelation(selectedEdge) ? selectedEdge : undefined}
            tableNames={names}
            onTableChange={edits.updateTable}
            onColumnChange={edits.updateColumn}
            onColumnRemoved={edits.removeColumnEdges}
            onRelationChange={edits.updateRelation}
            onDelete={deleteSelected}
            relationWarning={relationWarning(selectedEdge, tables)}
            lookTools={lookTools}
            tools={formatTools}
            edgeColor={style.edgeColor}
            dialect={dialect}
            onDialectChange={changeDialect}
          />
        ) : (
          <ElementPanel
            kind={kind}
            node={selectedNode}
            edge={selectedEdge && !isRelation(selectedEdge) ? selectedEdge : undefined}
            names={names}
            onNodeChange={edits.updateElement}
            onLinkChange={edits.updateLink}
            onMessageChange={edits.updateMessage}
            onMessageMove={edits.moveMessage}
            onMessageReverse={edits.reverseMessage}
            onSelfMessage={edits.addSelfMessage}
            onEditTable={(node) => setEditingTable({ id: node.id, data: node.data })}
            onEditPlan={(node) => setEditingPlan({ id: node.id, data: node.data })}
            onAddTopic={addTopicTo}
            onCopyTable={(data) => copyTable(data, style.fontFamily, wordPaint(data))}
            onDelete={deleteSelected}
            lookTools={lookTools}
            tools={formatTools}
            edgeColor={style.edgeColor}
          />
        )}
      </div>

      {dialogs.showDdl && <DdlDialog diagramName={name} nodes={tables} edges={relations} dialect={dialect} onClose={dialogs.closeDdl} />}
      {comparing && <CompareDialog file={comparing} currentId={activeId} onClose={dialogs.closeCompare} />}
      {dialogs.showMermaid && <MermaidDialog onOpen={onMermaidRead} onClose={dialogs.closeMermaid} />}
      {dialogs.showImport && <ImportDialog existing={tables} relations={relations} dialect={dialect} onImport={onImport} onClose={dialogs.closeImport} />}
      {dialogs.showShortcuts && <ShortcutsDialog onClose={dialogs.closeShortcuts} />}
      {dialogs.showNew && <NewDiagramDialog current={kind} onCreate={(newKind, withExample) => {
        setShowNew(false);
        onCreate(newKind, withExample);
      }} onClose={dialogs.closeNew} />}
      {dialogs.showRecent && (
        <RecentDialog
          currentId={activeId}
          openIds={tabs.map((t) => t.id)}
          onOpen={(p) => {
            setShowRecent(false);
            if (tabs.some((t) => t.id === p.id)) void activate(p.id);
            else loadDiagram(p.file, p);
          }}
          onClose={dialogs.closeRecent}
        />
      )}
      {dialogs.showImage && <ImageDialog openKind={nodes.length > 0 ? kind : null} onOpen={onImageRead} onClose={dialogs.closeImage} />}
      {editingTable && <DataTableDialog data={editingTable.data} isNew={!editingTable.id} diagramFont={style.fontFamily} wordPaint={wordPaint} onSave={onTableSaved} onClose={dialogs.closeTable} />}
      {editingPlan && <GanttDialog data={editingPlan.data} onSave={onPlanSaved} onClose={dialogs.closePlan} />}
      {editingTheme && (
        <ThemeDialog
          key={editingTheme.theme.id}
          theme={editingTheme.theme}
          isNew={editingTheme.isNew}
          onSave={saveTheme}
          onDelete={() => deleteTheme(editingTheme.theme.id)}
          onClose={closeTheme}
        />
      )}
      {exporting && <ExportDialog file={exporting.file} selectedIds={exporting.selectedIds} onClose={closeExport} />}
      {organizing && (
        <OrganizeDialog
          nodes={organizing.nodes}
          edges={organizing.edges}
          kind={kind}
          fontSize={style.fontSize}
          onPreview={onOrganizePreview}
          onAccept={acceptOrganize}
          onCancel={cancelOrganize}
        />
      )}
    </div>
  );
}

export default function App() {
  const [start, setStart] = useState(quickStart);
  useEffect(() => {
    if (start) return;
    const { projectId } = loadFromBrowser();
    getProject(projectId ?? '')
      .then((p) => setStart(p ? { file: p.file, projectId: p.id, savedHash: p.savedHash ?? diagramHash(p.file) } : sampleStart()))
      .catch(() => setStart(sampleStart()));
  }, [start]);
  if (!start) return null;
  return (
    <ReactFlowProvider>
      <Editor start={start} />
    </ReactFlowProvider>
  );
}
