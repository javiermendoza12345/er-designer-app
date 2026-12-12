import { useEffect, useMemo, useRef, useState } from 'react';
import { escapeXml, toDrawio } from './drawio';
import { downloadBlob, downloadJson, downloadText, safeFileName, toDiagramFile } from './io';
import { legendItems } from './Legend';
import { toMermaid, toReadme } from './mermaid';
import { PAPERS, buildPdf, pageLayout, type Paper } from './pdf';
import { canvasBlob, renderCanvas, renderSvg } from './render';
import type { DiagramFile } from './types';
import { useCopy } from './useCopy';
import { useEscape } from './useEscape';

type Format = 'png' | 'jpeg' | 'webp' | 'svg' | 'pdf' | 'html' | 'xml' | 'mermaid' | 'json';

const FORMATS: { id: Format; label: string; hint: string }[] = [
  { id: 'png', label: 'PNG', hint: 'Imagen nítida para documentos y correos.' },
  { id: 'pdf', label: 'PDF', hint: 'Para imprimir y compartir. El diagrama va como imagen en una sola página.' },
  { id: 'jpeg', label: 'JPEG', hint: 'Imagen más ligera, sin transparencia.' },
  { id: 'svg', label: 'SVG', hint: 'Se amplía sin perder nitidez. Ábrelo en un navegador: Word e Inkscape pueden no mostrarlo.' },
  { id: 'webp', label: 'WebP', hint: 'Imagen muy ligera para páginas web.' },
  { id: 'html', label: 'HTML', hint: 'Página con el diagrama; se abre en cualquier navegador.' },
  { id: 'xml', label: 'XML (draw.io)', hint: 'Se abre y se edita en draw.io / diagrams.net.' },
  { id: 'mermaid', label: 'Mermaid', hint: 'Texto que GitHub, GitLab o Notion dibujan dentro de un documento. Las posiciones las decide Mermaid.' },
  { id: 'json', label: 'JSON', hint: 'El archivo de este editor: se vuelve a abrir con Archivo → Abrir.' },
];

const IMAGE_FORMATS = new Set<Format>(['png', 'jpeg', 'webp']);

type Props = {
  file: DiagramFile;
  /** Elements that were selected when the dialog opened. */
  selectedIds: Set<string>;
  onClose: () => void;
};

/** Choice of format with a preview and the options that apply to it. */
export default function ExportDialog({ file, selectedIds, onClose }: Props) {
  const [format, setFormat] = useState<Format>('png');
  const [onlySelected, setOnlySelected] = useState(false);
  const [scale, setScale] = useState(2);
  const [transparent, setTransparent] = useState(false);
  const [paper, setPaper] = useState<Paper>('fit');
  const [landscape, setLandscape] = useState(true);
  const [preview, setPreview] = useState<{ url: string; width: number; height: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const textArea = useRef<HTMLTextAreaElement>(null);
  const { copied, copy } = useCopy();
  useEscape(onClose);

  const part = useMemo<DiagramFile>(() => {
    if (!onlySelected) return file;
    return {
      ...file,
      nodes: file.nodes.filter((n) => selectedIds.has(n.id)),
      edges: file.edges.filter((e) => selectedIds.has(e.source) && selectedIds.has(e.target)),
    };
  }, [file, onlySelected, selectedIds]);

  const mermaid = useMemo(() => (format === 'mermaid' ? toMermaid(part) : null), [format, part]);
  const readme = mermaid ? toReadme(mermaid) : '';

  const canBeTransparent = format === 'png' || format === 'webp' || format === 'svg';
  const background = transparent && canBeTransparent ? null : file.style.background;
  const options = useMemo(() => {
    const legend = (file.kind ?? 'er') === 'er' && file.style.showLegend !== false ? legendItems(part.nodes) : [];
    return { nodes: part.nodes, edges: part.edges, background, legend };
  }, [file, part, background]);

  useEffect(() => {
    let cancelled = false;
    // A short wait lets the canvas redraw without the selection outlines.
    new Promise((resolve) => setTimeout(resolve, 60))
      .then(() => renderCanvas(options, { maxWidth: 760, maxHeight: 760 }))
      .then(({ canvas, width, height }) => {
        if (!cancelled) setPreview({ url: canvas.toDataURL('image/png'), width, height });
      })
      .catch((err) => {
        if (!cancelled) setMessage(`No se pudo crear la vista previa: ${err instanceof Error ? err.message : err}`);
      });
    return () => {
      cancelled = true;
    };
  }, [options]);

  const run = async () => {
    setBusy(true);
    setMessage('');
    const name = safeFileName(file.name);
    try {
      switch (format) {
        case 'png':
        case 'jpeg':
        case 'webp': {
          const { canvas, reduced } = await renderCanvas(options, scale);
          downloadBlob(await canvasBlob(canvas, `image/${format}`, 0.93), `${name}.${format === 'jpeg' ? 'jpg' : format}`);
          if (reduced) {
            setMessage('El diagrama es muy grande: se exportó con la máxima resolución que permite el navegador.');
            return;
          }
          break;
        }
        case 'pdf': {
          const { canvas, width, height } = await renderCanvas(options, 3);
          const jpeg = new Uint8Array(await (await canvasBlob(canvas, 'image/jpeg', 0.95)).arrayBuffer());
          const bytes = buildPdf(jpeg, canvas, pageLayout(paper, landscape, width, height), file.name);
          downloadBlob(new Blob([bytes as BlobPart], { type: 'application/pdf' }), `${name}.pdf`);
          break;
        }
        case 'svg':
          downloadText(renderSvg(options), `${name}.svg`, 'image/svg+xml');
          break;
        case 'html':
          downloadText(htmlPage(file.name, renderSvg(options), file.style.background), `${name}.html`, 'text/html');
          break;
        case 'xml':
          downloadText(toDrawio(part), `${name}.drawio`, 'application/xml');
          break;
        case 'mermaid':
          // Data tables only exist in the Markdown version.
          if (mermaid?.tables) downloadText(readme, `${name}.md`, 'text/markdown');
          else downloadText(mermaid?.code ?? '', `${name}.mmd`, 'text/plain');
          break;
        case 'json':
          downloadJson(toDiagramFile(file.name, file.kind ?? 'er', part.nodes, part.edges, file.style));
          break;
      }
      onClose();
    } catch (err) {
      setMessage(`No se pudo exportar: ${err instanceof Error ? err.message : err}`);
    } finally {
      setBusy(false);
    }
  };

  const info = FORMATS.find((f) => f.id === format)!;
  const page = format === 'pdf' && preview ? pageLayout(paper, landscape, preview.width, preview.height) : null;

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal export" role="dialog" aria-label="Exportar">
        <header className="modal-header">
          <h3>Exportar «{file.name}»</h3>
          <button onClick={onClose} title="Cerrar (Esc)">
            ✕
          </button>
        </header>
        <div className="format-tabs" role="radiogroup" aria-label="Formato">
          {FORMATS.map((f) => (
            <button key={f.id} role="radio" aria-checked={format === f.id} className={format === f.id ? 'active' : ''} onClick={() => setFormat(f.id)}>
              {f.label}
            </button>
          ))}
        </div>
        <p className="hint">{info.hint}</p>
        <div className="export-body">
          <div className={`export-preview${background === null ? ' checkered' : ''}`}>
            {mermaid ? (
              <textarea ref={textArea} className="sql-output" readOnly value={readme} spellCheck={false} aria-label="Texto de Mermaid" />
            ) : !preview ? (
              <span className="hint">Preparando vista previa…</span>
            ) : page ? (
              <svg viewBox={`0 0 ${page.page[0]} ${page.page[1]}`} className="export-page">
                <rect width={page.page[0]} height={page.page[1]} fill="#fff" />
                <image href={preview.url} x={page.x} y={page.page[1] - page.y - page.h} width={page.w} height={page.h} />
              </svg>
            ) : (
              <img src={preview.url} alt="Vista previa" />
            )}
          </div>
          <div className="export-options">
            <label className="check">
              <input type="checkbox" checked={onlySelected} disabled={!selectedIds.size} onChange={(e) => setOnlySelected(e.target.checked)} />
              Solo la selección{selectedIds.size ? ` (${selectedIds.size})` : ''}
            </label>
            {IMAGE_FORMATS.has(format) && (
              <label>
                Tamaño
                <select value={scale} onChange={(e) => setScale(Number(e.target.value))}>
                  {[1, 2, 3, 4].map((s) => (
                    <option key={s} value={s}>
                      {s}×{preview ? ` (${preview.width * s} × ${preview.height * s} px)` : ''}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {canBeTransparent && (
              <label className="check">
                <input type="checkbox" checked={transparent} onChange={(e) => setTransparent(e.target.checked)} />
                Fondo transparente
              </label>
            )}
            {format === 'pdf' && (
              <>
                <label>
                  Tamaño del papel
                  <select value={paper} onChange={(e) => setPaper(e.target.value as Paper)}>
                    {Object.entries(PAPERS).map(([id, p]) => (
                      <option key={id} value={id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </label>
                {paper !== 'fit' && (
                  <div className="row">
                    <label className="check">
                      <input type="radio" checked={!landscape} onChange={() => setLandscape(false)} />
                      Vertical
                    </label>
                    <label className="check">
                      <input type="radio" checked={landscape} onChange={() => setLandscape(true)} />
                      Horizontal
                    </label>
                  </div>
                )}
              </>
            )}
            {mermaid && (
              <>
                <button className="primary" disabled={!readme} onClick={() => copy(readme, textArea.current)}>
                  {copied ? '¡Copiado!' : 'Copiar para README'}
                </button>
                <p className="hint">Pégalo en un archivo .md. Para traerlo de vuelta usa Archivo → Importar Mermaid…</p>
                {mermaid.warnings.map((w) => (
                  <p key={w} className="warning-box">
                    {w}
                  </p>
                ))}
              </>
            )}
            {message && <p className="warning-box">{message}</p>}
          </div>
        </div>
        <footer className="modal-footer">
          <span className="hint">{part.nodes.length} elementos</span>
          <button onClick={onClose}>Cerrar</button>
          <button className="primary" disabled={busy || !part.nodes.length || (!!mermaid && !readme)} onClick={run}>
            {busy ? 'Exportando…' : `Exportar ${info.label}`}
          </button>
        </footer>
      </div>
    </div>
  );
}

/** Standalone page with the picture; clicking it switches between fitting the window and real size. */
export function htmlPage(title: string, svg: string, background: string): string {
  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeXml(title)}</title>
<style>
body { margin: 0; background: ${/^#[0-9a-f]{3,8}$/i.test(background) ? background : '#ffffff'}; }
img { display: block; max-width: 100%; margin: 0 auto; cursor: zoom-in; }
img.real { max-width: none; cursor: zoom-out; }
</style>
</head>
<body>
<img alt="${escapeXml(title)}" title="Clic para cambiar entre ajustado y tamaño real" onclick="this.classList.toggle('real')" src="data:image/svg+xml;charset=utf-8,${escapeXml(encodeURIComponent(svg))}">
</body>
</html>
`;
}
