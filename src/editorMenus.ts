import type { ReactFlowInstance } from '@xyflow/react';
import type { useDarkMode } from './colorMode';
import { canLinkFiles } from './fileLinks';
import type { useHistory } from './history';
import type { Menu, Tool } from './TopBar';
import type { DiagramKind, DiagramStyle } from './types';
import type { useDialogs } from './useDialogs';
import type { useSelection } from './useSelection';

const MANUAL_URL = 'https://github.com/javiermendoza12345/er-designer-app/blob/main/docs/Manual%20de%20uso%20ER%20Designer.pdf';

type Toggle = (change: (shown: boolean) => boolean) => void;
type Context = Pick<ReactFlowInstance, 'zoomIn' | 'zoomOut'> & {
  kind: DiagramKind;
  style: DiagramStyle;
  history: ReturnType<typeof useHistory>;
  selection: ReturnType<typeof useSelection>;
  dialogs: ReturnType<typeof useDialogs>;
  /** The .json file of the project, or nothing. */
  fileName: string;
  isEmpty: boolean;
  hasTables: boolean;
  tabCount: number;
  /** Elements selected; `hasSelection` counts the lines too. */
  selectedCount: number;
  hasSelection: boolean;
  anyTableSelected: boolean;
  allCollapsed: boolean;
  canPaste: boolean;
  showLeft: boolean;
  setShowLeft: Toggle;
  showRight: boolean;
  setShowRight: Toggle;
  showMinimap: boolean;
  setShowMinimap: Toggle;
  darkMode: ReturnType<typeof useDarkMode>;
  saveFile: (saveAs?: boolean) => void;
  copySelection: () => boolean;
  setCollapsed: (collapsed: boolean) => void;
  toggleStyle: (key: 'showGrid' | 'snapToGrid' | 'showLegend') => void;
} & Record<'fit' | 'resetZoom' | 'openFile' | 'openRecent' | 'closeTab' | 'importTable' | 'compare' | 'onExport' | 'paste' | 'duplicate' | 'find' | 'onOrganize', () => void>;

/** The menus and the icon bar of the editor, as they are for the open diagram and what is selected. */
export function editorMenus(context: Context): { menus: Menu[]; tools: (Tool | false)[] } {
  const { kind, style, history, dialogs, fileName, isEmpty, hasTables, tabCount, selectedCount, hasSelection, anyTableSelected, allCollapsed, canPaste } = context;
  const { showLeft, setShowLeft, showRight, setShowRight, showMinimap, setShowMinimap, darkMode, zoomIn, zoomOut, resetZoom, fit, find } = context;
  const { openFile, openRecent, saveFile, closeTab, importTable, compare, onExport, copySelection, paste, duplicate, onOrganize, setCollapsed, toggleStyle } = context;
  const { deleteSelected, selectAll, restack, align, distribute } = context.selection;
  const isEr = kind === 'er';
  const organizes = kind !== 'sequence' && kind !== 'gantt';

  const menus: Menu[] = [
    {
      label: 'Archivo',
      items: [
        { label: 'Nuevo…', onClick: () => dialogs.setShowNew(true) },
        { label: 'Abrir…', shortcut: 'Ctrl+O', onClick: openFile },
        { label: 'Proyectos recientes…', onClick: openRecent },
        { label: fileName ? `Guardar en ${fileName}` : 'Guardar (.json)', shortcut: 'Ctrl+S', onClick: () => saveFile() },
        canLinkFiles() && { label: 'Guardar como…', shortcut: 'Ctrl+Shift+S', onClick: () => saveFile(true) },
        { label: 'Cerrar pestaña', onClick: () => closeTab(), disabled: tabCount < 2 },
        'sep',
        { label: 'Convertir imagen en diagrama…', onClick: () => dialogs.setShowImage(true) },
        { label: 'Importar tabla de datos…', onClick: importTable },
        { label: 'Importar Mermaid…', onClick: () => dialogs.setShowMermaid(true) },
        isEr && { label: 'Importar SQL…', onClick: () => dialogs.setShowImport(true) },
        isEr && { label: 'Generar SQL…', onClick: () => dialogs.setShowDdl(true) },
        isEr && { label: 'Comparar versiones…', onClick: () => compare(), disabled: !hasTables },
        'sep',
        { label: 'Exportar…', onClick: onExport, disabled: isEmpty },
      ],
    },
    {
      label: 'Editar',
      items: [
        { label: 'Deshacer', shortcut: 'Ctrl+Z', onClick: history.undo, disabled: !history.canUndo },
        { label: 'Rehacer', shortcut: 'Ctrl+Y', onClick: history.redo, disabled: !history.canRedo },
        'sep',
        { label: 'Cortar', shortcut: 'Ctrl+X', onClick: () => copySelection() && deleteSelected(), disabled: !selectedCount },
        { label: 'Copiar', shortcut: 'Ctrl+C', onClick: copySelection, disabled: !selectedCount },
        { label: 'Pegar', shortcut: 'Ctrl+V', onClick: paste, disabled: !canPaste },
        { label: 'Duplicar', shortcut: 'Ctrl+D', onClick: duplicate, disabled: !selectedCount },
        { label: 'Eliminar', shortcut: 'Supr', onClick: deleteSelected, disabled: !hasSelection },
        'sep',
        { label: 'Seleccionar todo', shortcut: 'Ctrl+A', onClick: selectAll },
        { label: 'Buscar…', shortcut: 'Ctrl+F', onClick: find, disabled: isEmpty },
      ],
    },
    {
      label: 'Vista',
      items: [
        { label: 'Acercar', onClick: () => zoomIn({ duration: 200 }) },
        { label: 'Alejar', onClick: () => zoomOut({ duration: 200 }) },
        { label: 'Tamaño real (100 %)', onClick: () => resetZoom() },
        { label: 'Ajustar vista', shortcut: 'Ctrl+Shift+H', onClick: fit },
        'sep',
        isEr && { label: anyTableSelected ? 'Encoger las tablas seleccionadas' : 'Encoger todas las tablas', onClick: () => setCollapsed(true), disabled: !hasTables },
        isEr && { label: anyTableSelected ? 'Expandir las tablas seleccionadas' : 'Expandir todas las tablas', onClick: () => setCollapsed(false), disabled: !hasTables },
        isEr && 'sep',
        { label: 'Panel de elementos', checked: showLeft, onClick: () => setShowLeft((v) => !v) },
        { label: 'Panel de propiedades', checked: showRight, onClick: () => setShowRight((v) => !v) },
        { label: 'Minimapa', checked: showMinimap, onClick: () => setShowMinimap((v) => !v) },
        { label: 'Modo oscuro', checked: darkMode.dark, onClick: darkMode.toggle },
        'sep',
        { label: 'Cuadrícula', checked: style.showGrid, onClick: () => toggleStyle('showGrid') },
        { label: 'Ajustar a la cuadrícula', checked: style.snapToGrid, onClick: () => toggleStyle('snapToGrid') },
        isEr && { label: 'Leyenda de colores', checked: style.showLegend !== false, onClick: () => toggleStyle('showLegend') },
      ],
    },
    {
      label: 'Organizar',
      items: [
        organizes && { label: 'Organizar mi diagrama…', onClick: onOrganize, disabled: isEmpty },
        organizes && 'sep',
        { label: 'Traer al frente', onClick: () => restack('front'), disabled: !selectedCount },
        { label: 'Enviar al fondo', onClick: () => restack('back'), disabled: !selectedCount },
        'sep',
        { label: 'Alinear a la izquierda', onClick: () => align('left'), disabled: selectedCount < 2 },
        { label: 'Centrar horizontalmente', onClick: () => align('center'), disabled: selectedCount < 2 },
        { label: 'Alinear a la derecha', onClick: () => align('right'), disabled: selectedCount < 2 },
        { label: 'Alinear arriba', onClick: () => align('top'), disabled: selectedCount < 2 },
        { label: 'Centrar verticalmente', onClick: () => align('middle'), disabled: selectedCount < 2 },
        { label: 'Alinear abajo', onClick: () => align('bottom'), disabled: selectedCount < 2 },
        'sep',
        { label: 'Distribuir horizontalmente', onClick: () => distribute('x'), disabled: selectedCount < 3 },
        { label: 'Distribuir verticalmente', onClick: () => distribute('y'), disabled: selectedCount < 3 },
      ],
    },
    {
      label: 'Ayuda',
      items: [
        { label: 'Atajos de teclado', onClick: () => dialogs.setShowShortcuts(true) },
        { label: 'Manual de uso (en línea)', onClick: () => window.open(MANUAL_URL, '_blank', 'noopener') },
      ],
    },
  ];

  const tools: (Tool | false)[] = [
    'sep',
    { icon: 'zoomIn', title: 'Acercar', onClick: () => zoomIn({ duration: 200 }) },
    { icon: 'zoomOut', title: 'Alejar', onClick: () => zoomOut({ duration: 200 }) },
    { icon: 'fit', title: 'Ajustar vista (Ctrl+Shift+H)', onClick: fit },
    { icon: 'search', title: 'Buscar (Ctrl+F)', onClick: find, disabled: isEmpty },
    'sep',
    { icon: 'undo', title: 'Deshacer (Ctrl+Z)', onClick: history.undo, disabled: !history.canUndo },
    { icon: 'redo', title: 'Rehacer (Ctrl+Y)', onClick: history.redo, disabled: !history.canRedo },
    'sep',
    { icon: 'trash', title: 'Eliminar (Supr)', onClick: deleteSelected, disabled: !hasSelection },
    { icon: 'duplicate', title: 'Duplicar (Ctrl+D)', onClick: duplicate, disabled: !selectedCount },
    { icon: 'front', title: 'Traer al frente', onClick: () => restack('front'), disabled: !selectedCount },
    { icon: 'back', title: 'Enviar al fondo', onClick: () => restack('back'), disabled: !selectedCount },
    'sep',
    { icon: 'alignLeft', title: 'Alinear a la izquierda', onClick: () => align('left'), disabled: selectedCount < 2 },
    { icon: 'alignCenter', title: 'Centrar horizontalmente', onClick: () => align('center'), disabled: selectedCount < 2 },
    { icon: 'alignTop', title: 'Alinear arriba', onClick: () => align('top'), disabled: selectedCount < 2 },
    { icon: 'alignMiddle', title: 'Centrar verticalmente', onClick: () => align('middle'), disabled: selectedCount < 2 },
    organizes && { icon: 'layout', title: 'Organizar mi diagrama', label: 'Organizar', onClick: onOrganize, disabled: isEmpty },
    isEr && {
      icon: allCollapsed ? 'expand' : 'collapse',
      title: allCollapsed ? 'Expandir todas las tablas' : 'Encoger todas las tablas',
      onClick: () => setCollapsed(!allCollapsed),
      disabled: !hasTables,
    },
    'sep',
    kind === 'tables' && { icon: 'import', title: 'Importar una tabla de Excel, Word o CSV', label: 'Importar tabla', onClick: importTable },
    isEr && { icon: 'import', title: 'Importar SQL', label: 'Importar SQL', onClick: () => dialogs.setShowImport(true) },
    isEr && { icon: 'database', title: 'Generar SQL', label: 'Generar SQL', onClick: () => dialogs.setShowDdl(true) },
    { icon: 'image', title: 'Convertir la imagen de una tabla o de un diagrama ER o de flujo', label: 'Desde imagen', onClick: () => dialogs.setShowImage(true) },
    { icon: 'export', title: 'Exportar a PNG, PDF, JPEG, SVG, WebP, HTML, XML, Mermaid o JSON', label: 'Exportar', onClick: onExport, disabled: isEmpty },
    'spacer',
    { icon: darkMode.dark ? 'sun' : 'moon', title: darkMode.dark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro', onClick: darkMode.toggle },
    { icon: 'panelLeft', title: 'Mostrar u ocultar el panel de elementos', onClick: () => setShowLeft((v) => !v), active: showLeft },
    { icon: 'panelRight', title: 'Mostrar u ocultar el panel de propiedades', onClick: () => setShowRight((v) => !v), active: showRight },
  ];

  return { menus, tools };
}
