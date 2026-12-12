import { useEffect } from 'react';

const SHORTCUTS: [string, string][] = [
  ['Ctrl+S', 'Guardar en el mismo archivo .json'],
  ['Ctrl+Shift+S', 'Guardar como otro archivo'],
  ['Ctrl+O', 'Abrir un diagrama'],
  ['Alt+1  …  Alt+9', 'Ir a la pestaña 1 a 9'],
  ['Ctrl+F', 'Buscar una tabla, columna o figura'],
  ['Ctrl+Z', 'Deshacer'],
  ['Ctrl+Y  /  Ctrl+Shift+Z', 'Rehacer'],
  ['Ctrl+C  /  Ctrl+X  /  Ctrl+V', 'Copiar, cortar y pegar'],
  ['Ctrl+D', 'Duplicar lo seleccionado'],
  ['Ctrl+A', 'Seleccionar todo'],
  ['Supr  /  Retroceso', 'Eliminar lo seleccionado'],
  ['Ctrl+Shift+H', 'Ajustar la vista al diagrama'],
  ['Shift + arrastrar', 'Seleccionar varios elementos con un recuadro'],
  ['Rueda del ratón', 'Acercar o alejar'],
  ['Doble clic en una figura', 'Escribir su texto'],
  ['Ctrl+B  /  Ctrl+I  /  Ctrl+U', 'Negrita, cursiva y subrayado, al escribir en una nota'],
  ['Tab  /  Shift+Tab', 'Subir o bajar el nivel de una lista, en una nota'],
  ['Tab  /  Enter', 'En un mapa mental: agregar un subtema o un tema al mismo nivel'],
  ['Doble clic en una línea', 'Escribir su etiqueta'],
];

export default function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal shortcuts-modal" role="dialog" aria-label="Atajos de teclado">
        <header className="modal-header">
          <h3>Atajos de teclado</h3>
          <button onClick={onClose} title="Cerrar (Esc)">
            ✕
          </button>
        </header>
        <table className="shortcuts-table">
          <tbody>
            {SHORTCUTS.map(([keys, what]) => (
              <tr key={keys}>
                <td>
                  <kbd>{keys}</kbd>
                </td>
                <td>{what}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <footer className="modal-footer">
          <span className="hint">Dentro de un campo de texto, Ctrl+Z, Ctrl+C, Ctrl+V y Ctrl+A actúan sobre el texto.</span>
          <button className="primary" onClick={onClose}>
            Cerrar
          </button>
        </footer>
      </div>
    </div>
  );
}
