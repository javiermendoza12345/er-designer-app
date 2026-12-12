# ER Designer

Editor de diagramas en el navegador: entidad-relación (con SQL de Oracle, PostgreSQL, MySQL y SQL Server), diagramas de flujo, procesos con carriles (BPMN básico), UML (clases, casos de uso, actividad, estados y secuencia), arquitectura, modelo C4, mapas mentales, planes de trabajo (Gantt) y tablas de datos para documentos. Arrastras los elementos, los acomodas, cambias fuentes y colores y exportas el diagrama a nueve formatos. También abre archivos de draw.io y diagramas escritos en Mermaid.

**Úsalo en línea:** <https://javiermendoza12345.github.io/er-designer-app/>. No pide cuenta: los diagramas se guardan en el navegador de cada quien y no se envían a ningún servidor.

![Diagrama entidad-relación de una tienda en ER Designer, con el panel Estilo abierto](docs/img/entidad-relacion.png)

## Capturas

| Diagrama de flujo | UML: clases |
|---|---|
| [![Diagrama de flujo con una decisión seleccionada](docs/img/flujo.png)](docs/img/flujo.png) | [![Diagrama de clases con herencia e interfaz](docs/img/uml-clases.png)](docs/img/uml-clases.png) |
| **UML: secuencia** | **SQL de Oracle generado** |
| [![Diagrama de secuencia con cuatro participantes](docs/img/uml-secuencia.png)](docs/img/uml-secuencia.png) | [![Script CREATE TABLE generado desde el diagrama](docs/img/sql-oracle.png)](docs/img/sql-oracle.png) |
| **Procesos con carriles** | **Gantt** |
| [![Proceso de un pedido repartido en los carriles Cliente, Tienda y Almacén](docs/img/procesos.png)](docs/img/procesos.png) | [![Plan de trabajo con fases, tareas, hitos y dependencias](docs/img/gantt.png)](docs/img/gantt.png) |
| **Modelo C4** | **UML: estados** |
| [![Contenedores de una tienda en línea con sus sistemas externos](docs/img/modelo-c4.png)](docs/img/modelo-c4.png) | [![Estados de un pago con un estado compuesto](docs/img/uml-estados.png)](docs/img/uml-estados.png) |
| **Arquitectura** | **Mapa mental** |
| [![Diagrama de arquitectura con servicios, cola, caché y base de datos dentro de un ambiente](docs/img/arquitectura.png)](docs/img/arquitectura.png) | [![Mapa mental con cinco ramas de colores](docs/img/mapa-mental.png)](docs/img/mapa-mental.png) |
| **Modo oscuro** | |
| [![El mismo diagrama entidad-relación en modo oscuro](docs/img/modo-oscuro.png)](docs/img/modo-oscuro.png) | |

## Uso sin conexión

Abre `dist/index.html` con doble clic. Es un solo archivo con todo incluido, así que puedes copiarlo a cualquier carpeta o equipo.

El archivo ya compilado está en el repositorio: descarga [`dist/index.html`](dist/index.html) (en GitHub, botón *Download raw file*) y ábrelo, sin instalar nada. Después de cambiar el código, ejecuta `npm run build` y sube también el `dist/index.html` nuevo para que siga al día.

La versión en línea se publica sola con cada cambio en `main` ([`.github/workflows/pages.yml`](.github/workflows/pages.yml)): prueba, compila y sube `dist`; si una prueba falla, no se publica. En una copia propia del repositorio hay que activarla una vez en *Settings → Pages → Source: GitHub Actions*. Los diagramas de la versión en línea y los del archivo local se guardan por separado; para pasarlos de una a otro usa el `.json`.

## Desarrollo

Requiere Node.js.

```powershell
npm install
npm run dev        # http://localhost:5173 con recarga automática
npm run build      # genera dist/index.html (un solo archivo)
npm test           # pruebas automáticas (vitest)
```

GitHub revisa los tipos, corre las pruebas y compila en cada subida y en cada *pull request* ([`.github/workflows/tests.yml`](.github/workflows/tests.yml)). El resultado aparece en la pestaña *Actions* y junto a cada commit.

## Funciones

### Barra superior

- **Modo oscuro:** se activa con el botón de la luna o en *Vista → Modo oscuro*; mientras no elijas, sigue el modo del sistema. Solo cambia cómo se ve el editor: los colores del diagrama y las imágenes exportadas son los mismos.
- **Menús:** *Archivo* (nuevo, abrir, guardar, guardar como, proyectos recientes, convertir una imagen, importar una tabla de datos o un diagrama de Mermaid, exportar y, en ER, importar SQL, generar SQL y comparar versiones), *Editar* (deshacer, rehacer, cortar, copiar, pegar, duplicar, eliminar, seleccionar todo, buscar), *Vista* (zoom, ajustar vista, mostrar u ocultar paneles, minimapa, modo oscuro, cuadrícula y leyenda), *Organizar* (ordenar automáticamente, traer al frente, enviar al fondo, alinear y distribuir) y *Ayuda* (atajos de teclado y manual).
- **Barra de iconos:** zoom en porcentaje, acercar, alejar y ajustar; deshacer y rehacer; eliminar, duplicar, traer al frente y enviar al fondo; alinear y ordenar; encoger o expandir todas las tablas; importar SQL, generar SQL, Desde imagen y Exportar. A la derecha, dos botones muestran u ocultan los paneles laterales. Los iconos se desactivan cuando no aplican (por ejemplo, alinear necesita 2 elementos seleccionados y distribuir 3).
- **Nombre y tipo:** el nombre del diagrama se edita directamente en la barra azul, junto al tipo de diagrama.
- **Cambios sin guardar:** si el diagrama cambió desde la última vez que lo guardaste (o abriste) como `.json`, aparece el aviso *Cambios sin guardar*; un clic sobre él lo guarda. El guardado automático en el navegador sigue funcionando aparte.
- **Guardar en el mismo archivo (Chrome y Edge):** la primera vez, `Ctrl+S` pregunta dónde guardar; después escribe en ese mismo `.json`, sin descargar copias. También funciona con los archivos abiertos con `Ctrl+O` y al volver a un proyecto reciente. El navegador pide permiso para editar el archivo, normalmente una vez por sesión. Si el archivo cambió fuera del editor, pregunta antes de reemplazarlo. `Ctrl+Shift+S` (*Guardar como…*) guarda en otro archivo. En otros navegadores se descarga una copia, como antes.
- **Buscar (`Ctrl+F`):** encuentra tablas, columnas, clases, figuras y participantes por nombre, el texto de las tablas de datos y las tareas de un Gantt, sin importar mayúsculas ni acentos. `Enter` o las flechas recorren los resultados y el lienzo se mueve a cada uno. `TABLA.COLUMNA` busca la columna de una tabla concreta.
- **Organizar:** el botón abre una ventana con distintas formas de acomodar el diagrama, cada una con su miniatura. Al elegir una se ve en el lienzo; *Aplicar* la deja y *Cancelar* regresa todo a su lugar. No aplica a los diagramas de secuencia ni a los Gantt.
- **Estilos:** 11 estilos listos en *Estilo del diagrama*, más las casillas *Redondeado*, *Bosquejo* (trazo a mano) y *Sombra*. Se pueden deshacer.
- **Mis temas:** *+ Nuevo tema* crea un tema a partir del aspecto actual, con vista previa: colores, bordes y espacio de las tablas, figuras, conexiones, fondo y fuentes. Sirve en cualquier tipo de diagrama. Los temas se guardan en el navegador (localStorage) y cada diagrama lleva una copia del que usa, así que se ve igual en otro equipo. *Exportar* e *Importar…* los pasan a otro navegador en un `.json`.
- **Panel derecho en tres pestañas:** al seleccionar una nota, tabla, figura, clase, participante o línea aparecen *Estilo* (colores listos, relleno, gradiente, borde, grosor, opacidad, sombra, copiar y pegar estilo, borrar formato), *Texto* (contenido, fuente, tamaño, negrita, cursiva, subrayado, alineación y espacio) y *Organizar* (orden, tamaño, posición, rotación, voltear, alinear, agrupar y bloquear). Muestra solo lo que aplica a cada elemento: gradiente, rotación y alineación del texto son de las figuras. Con varios seleccionados, los cambios se aplican a todos.
- **Agrupar y bloquear:** los elementos agrupados se seleccionan y se mueven juntos. Uno bloqueado no se mueve, no cambia de tamaño y no se borra hasta desbloquearlo.
- **Bordes y aspecto de cada tabla:** en la pestaña *Estilo* del panel derecho, para tablas ER y tablas de datos: líneas interiores, tipo y grosor de línea, borde exterior, esquinas, espacio, alineación del encabezado y colores. También se puede aplicar un tema a una sola tabla, usar su aspecto en todas, guardarlo como tema o quitarlo. Los estilos incluidos cambian los colores y respetan los bordes personalizados; un tema propio reemplaza todo.
- **Exportar:** PNG, JPEG, WebP, SVG, PDF (una página, tamaño de papel y orientación a elegir), HTML, XML de draw.io (editable en diagrams.net), Mermaid y JSON. Con vista previa, escala de 1× a 4×, fondo transparente y *solo la selección*. El SVG usa HTML incrustado: se ve bien en navegadores, pero puede no verse en Word o Inkscape; ahí conviene PNG.
- **Abrir archivos de draw.io:** *Archivo → Abrir…* lee `.drawio`, `.xml` y los `.svg` que draw.io guarda con el diagrama dentro. Cada página se abre en su pestaña y el tipo de diagrama se reconoce solo. Conserva posiciones, textos, colores, líneas, contenedores y tablas con sus columnas. Los íconos e imágenes quedan como cajas con su nombre y las líneas que no unen dos elementos no se traen; un aviso dice qué cambió. El archivo original no se modifica: al guardar se crea un `.json`.
- **Mermaid:** *Exportar → Mermaid* da el texto del diagrama, con *Copiar para README* para pegarlo en un documento de GitHub, GitLab o Notion, que lo dibujan solos. *Archivo → Importar Mermaid…* (o abrir un `.mmd` o `.md`) hace lo contrario con los diagramas ER, de flujo, clases, estados, secuencia, mapa mental y Gantt; de un README toma todos sus bloques, cada uno en su pestaña. Mermaid decide las posiciones, así que no se conservan; para eso está el `.json`.
- **Texto de las notas:** barra con negrita (`Ctrl+B`), cursiva (`Ctrl+I`), subrayado (`Ctrl+U`), tachado, listas con viñetas o numeradas (`Tab` cambia el nivel), color de letra, resaltado y cinco tamaños, sobre la nota o en el panel. El formato se ve mientras escribes. `Enter` agrega otra línea; `Ctrl+Enter` o un clic fuera termina. Se puede pegar texto con formato de otros programas. La nota crece si el texto no cabe. El formato sale en las imágenes, PDF, HTML y draw.io.
- **Pestañas:** varios diagramas abiertos a la vez, de cualquier tipo, en la barra de pestañas. Cada una conserva su contenido, zoom e historial de deshacer; *Nuevo…*, *Abrir…* y los proyectos recientes se abren en una pestaña propia. Se cambia con un clic o `Alt+1` … `Alt+9`, y se cierra con la ✕ o el botón central del ratón (lo editado sigue en Proyectos recientes). Se puede copiar y pegar de una a otra. Al volver a abrir el editor aparecen las mismas pestañas, sin el historial de deshacer.
- **Proyectos recientes:** cada proyecto se guarda solo mientras trabajas, en el navegador (IndexedDB, más un borrador inmediato en localStorage). Se recuperan en *Archivo → Proyectos recientes…* aunque se cierre el navegador o se apague el equipo; un apagón puede perder los últimos segundos. Viven en ese navegador y ese equipo: si se borran los datos del navegador, se pierden. Para conservarlos o moverlos, guarda el `.json`.
- **Desde imagen:** convierte la imagen de una tabla de datos o de un diagrama entidad-relación o de flujo (archivo, pegada, arrastrada o por URL; el tipo se reconoce solo) en un diagrama editable o un `.json`. En *Texto del resultado* se elige dejarlo como está o traducirlo a inglés o español. Dos caminos:
  - *Automático:* usa la API de Claude con tu clave. La clave no se guarda; cada lectura se cobra en tu cuenta y la imagen se envía a Anthropic. Si el modelo declina la imagen, la API puede reintentar con otro modelo (`fallbacks`).
  - *Con un chat de Claude:* copia las instrucciones, pégalas con la imagen en un chat y trae la respuesta. No necesita clave.

### Tipos de diagrama

**Nuevo…** pide el tipo de diagrama, con la opción de empezar con un ejemplo. La paleta de la izquierda muestra solo los elementos de ese tipo; Importar SQL, Generar SQL y Comparar versiones solo aparecen en los diagramas ER.

| Tipo | Elementos | Líneas |
|---|---|---|
| Entidad-relación | Tabla, nota | Relación con flecha o pata de gallo |
| Diagrama de flujo | Inicio/fin, proceso, decisión, entrada/salida, documento, subproceso, base de datos, conector, nota | Flecha, línea, flecha punteada |
| UML: clases | Clase, interfaz, enumeración (atributos y métodos, uno por línea), paquete, nota | Asociación, asociación dirigida, herencia, implementación, dependencia, agregación, composición, con multiplicidades en los extremos |
| UML: casos de uso | Actor, caso de uso, sistema (límite), nota | Asociación, «include», «extend», generalización |
| Procesos con carriles | Carril, inicio, tarea, decisión, en paralelo, mensaje, espera, fin, documento, almacén de datos, nota | Secuencia, mensaje, asociación |
| UML: actividad | Inicio, fin, acción, decisión/unión, fork/join, partición, nota | Flujo (con guardas como etiqueta, p. ej. `[sí]`) |
| UML: estados | Inicio, fin, estado, estado con acciones, estado compuesto, elección, fork/join, historial, nota | Transición, con `evento [condición] / acción` como etiqueta |
| UML: secuencia | Participante, actor, nota | Mensajes síncronos, asíncronos, de respuesta y de creación, y mensajes a sí mismo |
| Arquitectura | Servicio, aplicación, base de datos, cola / tema, caché, sistema externo, usuario, ambiente / red, servidor, nota | Llamada, mensaje / evento, ida y vuelta, conexión |
| Modelo C4 | Persona, sistema, sistema externo, contenedor, base de datos, componente, límite, nota | Usa, usa (asíncrono) |
| Mapa mental | Tema central, tema, nota | Rama, relación punteada |
| Gantt | Plan de trabajo, nota | Las dependencias se escriben en el plan |
| Tablas para documentos | Tabla de datos, nota | Flecha, línea |

- **Figuras:** doble clic para escribir su texto (Enter guarda, Shift+Enter agrega una línea, Esc cancela). Se redimensionan arrastrando sus esquinas cuando están seleccionadas. Relleno, borde, color de texto, fuente y tamaño de letra en el panel derecho.
- **Unir elementos:** arrastra desde uno de los puntos de un elemento y suéltalo sobre otro elemento (no hace falta atinar a su punto). Al mover un elemento, sus líneas se reconectan por los lados que se miran. El tipo de línea, los extremos, la etiqueta, el trazo (recto, en ángulo o curvo) y la línea punteada se cambian en el panel.
- **Decisiones:** las dos primeras líneas que salen de una decisión se etiquetan solas como **Sí** y **No** (en actividad, `[sí]` y `[no]`). Se cambian con doble clic sobre la línea, o con los botones rápidos Sí / No del panel.
- **Etiquetas de líneas:** doble clic sobre cualquier línea para escribir su etiqueta.
- **Secuencia:** los participantes comparten la misma línea superior y solo se mueven a los lados. Cada mensaje nuevo se coloca debajo del anterior; su orden se cambia con Subir / Bajar, y las líneas de vida se alargan solas.
- **Arquitectura:** *Ambiente / red* y *Servidor* son marcos que agrupan lo que tienen dentro, también uno dentro de otro. Al arrastrar un marco desde su título o su borde se mueve todo su contenido, y *Organizar* acomoda cada marco por dentro sin sacar nada de él. Las líneas unen elementos, no marcos.
- **Procesos con carriles:** un carril por responsable. Al mover un carril se mueve lo que contiene y, al soltarlo, toma su lugar entre los demás; al cambiar su tamaño los otros se recorren. *Organizar → Por carriles* ordena el proceso de izquierda a derecha sin sacar nada de su carril. Es la parte básica de BPMN; no importa ni exporta archivos `.bpmn`.
- **Modelo C4:** en cada cuadro la primera línea es el nombre, la que va entre `[corchetes]` es el tipo o la tecnología, y el resto es la descripción. Conviene un diagrama por nivel (contexto, contenedores, componentes).
- **Estados:** un *estado compuesto* contiene otros estados y los mueve con él. Los diagramas de actividad guardados con estados se abren igual.
- **Mapa mental:** con un tema seleccionado, `Tab` agrega un subtema y `Enter` otro al mismo nivel; el mapa se acomoda solo. Al arrastrar un tema se mueve toda su rama.
- **Gantt:** doble clic abre la tabla de tareas (tipo, fechas, días, avance y *Después de*). En el lienzo se arrastra una barra para moverla, o su extremo derecho para alargarla, y las tareas que dependen de ella se recorren si hace falta. Una fase toma las fechas y el avance de sus tareas. Escala por día, semana o mes, línea de hoy y fines de semana sombreados. Los días son de calendario: no hay días festivos ni asignación de personas. Máximo 300 filas.

### Tablas de datos

Tablas sencillas de filas y columnas para documentos. Tienen su propio tipo de diagrama (*Tablas para documentos*) y también se pueden agregar a un diagrama ER. No forman parte del SQL.

- **Importar:** *Archivo → Importar tabla de datos…*. Se pegan las celdas copiadas de Excel, Word, una página o una herramienta de SQL, o se abre un CSV. También lee Markdown y la salida de SQL*Plus. Los `.xlsx` no se abren directamente: copia las celdas o guárdalos como CSV. Máximo 500 filas y 40 columnas.
- **Editar:** doble clic sobre la tabla. Se agregan, quitan y mueven filas y columnas (arrastrando ⠿, o con las flechas del teclado sobre él), y al pegar varias celdas se llenan desde la celda elegida.
- **Traducir español ↔ inglés:** al importar o después, desde el editor. Usa el traductor integrado de Chrome y Edge, que trabaja en el equipo sin enviar el texto a ningún servicio; la primera vez descarga el idioma y, si Chrome falla mientras lo instala, se vuelve a intentar solo. Los códigos, números y nombres con guion bajo (`CODE_A1B`, `TIPO_PAGO`) no cambian. *Con Claude…* da las instrucciones para traducir en un chat, útil en otros navegadores. *Deshacer traducción* regresa al texto anterior.
- **Aspecto:** título, colores del encabezado, filas alternadas, fuente y ancho máximo de columna. Con una columna de activos (`ACTIVE_FLG`, `ACTIVO`…), las filas inactivas salen atenuadas y en cursiva, y el valor activo en verde; se reconoce sola al importar.
- **Copiar para Word:** copia la tabla con su formato, para pegarla como tabla editable. También se exporta a todos los formatos.

### Diagramas ER

- **Tablas:** arrastra "Tabla" desde el panel izquierdo (o haz clic). Edita nombre, columnas, tipo, PK, FK y nulos en el panel derecho.
- **Encoger y expandir:** el botón − / + del encabezado reduce la tabla a su título sin perder sus relaciones; en la barra de iconos se hace con todas a la vez. Se guarda en el archivo.
- **Relaciones:** pasa el ratón sobre una tabla y arrastra desde el punto de una columna hasta otra columna. Por defecto se dibujan con **pata de gallo** y líneas grises: `||` en el lado «uno», `|<` en «uno o muchos», `o<` en «cero o muchos» y `o|` en «cero o uno». En **Estilo del diagrama → Relaciones** puedes cambiar a una línea azul con flecha hacia la tabla referenciada (la que tiene la PK); al cambiar, el color de las líneas cambia solo si no lo habías personalizado. En el panel derecho eliges la cardinalidad de cada lado y una etiqueta. Con flechas, la cardinalidad se escribe en cada extremo (`1`, `0..1`, `1..N`, `0..N`); se puede ocultar con *Mostrar cardinalidad*. Si la cardinalidad contradice la dirección de la FK (por ejemplo, «muchos» en el lado de la PK) o los dos lados son «muchos», el panel lo avisa; **⇄ Invertir** la corrige.
- **Base de datos:** cada diagrama es para Oracle, PostgreSQL, MySQL / MariaDB o SQL Server. Se elige en el panel derecho, sin nada seleccionado; al cambiarla, los tipos y los valores por defecto se convierten, con un aviso de los que conviene revisar. Las sugerencias de tipos son las de esa base. La casilla *Auto* marca las columnas que numera la base (`IDENTITY`, `AUTO_INCREMENT` o `SERIAL`).
- **Importar SQL:** pega un script de cualquiera de esas bases (o abre un `.sql`) y se genera el diagrama ya acomodado. La base se detecta sola y se puede elegir a mano. Lee `CREATE TABLE` (columnas, tipos, `NOT NULL`, PK, FK en línea o como constraint), `ALTER TABLE … ADD` y `MODIFY`, y `COMMENT ON TABLE/COLUMN`; ignora secuencias, índices, `SELECT`, `ALTER SESSION`, bloques PL/SQL, etc. Las tablas referenciadas que no están en el script se crean punteadas como **externas** (no se generan en el SQL). Puedes reemplazar el diagrama o agregar al actual. Con **Agregar al diagrama actual**, un script que solo tiene `ALTER TABLE` se aplica a las tablas que ya están dibujadas: los campos nuevos quedan marcados en verde. Si la tabla no está en el diagrama, se dibuja como externa con solo las columnas que menciona el script.
- **Líneas que no se enciman:** cuando varias relaciones cruzan el mismo espacio entre tablas, cada una baja por su propio carril vertical (separados 14 px), en el orden que produce menos cruces. Se recalcula al mover las tablas.
- **Resaltado:** al pasar el ratón sobre una tabla (o seleccionarla) sus relaciones se pintan en azul y más gruesas, y las demás se atenúan; lo mismo al pasar sobre una línea. Así se ve de qué tabla a qué tabla va cada relación. No afecta a las imágenes exportadas.
- **Restricciones:** el diagrama guarda el `DEFAULT` de cada columna, el nombre de la PK, los `UNIQUE` y `CHECK` de cada tabla, y en cada relación el nombre de la FK y su `ON DELETE` (CASCADE / SET NULL). Todo se lee al importar, se edita en el panel derecho y se escribe igual al generar el SQL. Las FK compuestas se guardan como varias líneas unidas y se generan como una sola constraint. Los nombres vacíos se generan automáticamente (`PK_`, `UK_`, `CK_`, `FK_`).
- **Al mover tablas:** al mover una tabla, las líneas se conectan solas por los lados que se miran.
- **Comentarios:** cada tabla y columna puede tener comentario; se ve al pasar el ratón y se genera como `COMMENT ON` en el SQL.
- **Cambios en columnas:** cada columna tiene un estado (Normal / Nuevo / Por eliminar) en el panel derecho. Los campos nuevos se resaltan en verde y los que se van a eliminar en rojo, también en las imágenes exportadas. En el SQL se marcan con `-- NUEVO` / `-- POR ELIMINAR` y al final se agregan, comentados, los `ALTER TABLE ... ADD` / `DROP COLUMN` correspondientes.
- **Aspecto de las tablas:** encabezado azul oscuro, filas alternas, insignias **PK** (naranja) y **FK** (azul; el nombre de la columna FK va en azul y cursiva) y el tipo de dato a la derecha. Cada tabla puede tener un **pie de tabla** opcional (por ejemplo `+ campos de auditoría`), que no se genera en el SQL. Las tablas externas tienen encabezado claro con borde azul.
- **Leyenda:** debajo del diagrama aparece una leyenda con los colores que se usan (campo nuevo, campo por eliminar, tabla externa); también sale en las imágenes exportadas. Se oculta con *Mostrar leyenda de colores*.
- **Estilo:** fuente y tamaño del diagrama, fuente propia por tabla, color de encabezado por tabla o para todas a la vez (**Aplicar a todas**), color de líneas y fondo, cuadrícula. Los diagramas guardados antes conservan sus colores de encabezado y de líneas.
- **Archivos:** Guardar/Abrir en `.json` (el archivo guarda el tipo de diagrama; los `.json` anteriores se abren como ER). Además hay guardado automático en el navegador.
- **Generar SQL:** el botón *Generar SQL* escribe el script para la base del diagrama, o para otra convirtiendo los tipos sin cambiar el diagrama. Contiene `CREATE TABLE` (con `NOT NULL` y `PRIMARY KEY`) más las llaves foráneas con `ALTER TABLE` al final. Opcionalmente agrega un esquema y `DROP TABLE` que no fallan si la tabla no existe. Se puede copiar o descargar como `.sql`.
  - Qué tabla es la padre en cada relación: la que **no** tiene la columna marcada como FK; si no hay marcas FK, la de la columna PK; si tampoco, el lado "uno" de la cardinalidad.
  - Avisa de relaciones muchos a muchos (requieren tabla intermedia), tipos distintos entre FK y PK, tablas sin PK, nombres repetidos, palabras reservadas, etc.
- **Comparar versiones:** *Archivo → Comparar versiones…* compara el diagrama con un proyecto reciente, un `.json` guardado antes o el script `.sql` de la base. Muestra las tablas, columnas, restricciones y relaciones que cambiaron y genera el script `ALTER TABLE` para pasar de una versión a la otra (*⇄ Invertir* cambia el sentido). Lo que borra datos (`DROP TABLE`, `DROP COLUMN`) va como comentario hasta marcar *Incluir lo que borra datos*. Las columnas marcadas *Por eliminar* cuentan como eliminadas. El script no se ejecuta: revísalo y haz un respaldo antes de correrlo.
- **Atajos:** `Supr`/`Retroceso` borra la selección, `Shift` + arrastrar selecciona varios elementos, la rueda del ratón hace zoom. `Ctrl+S` guarda, `Ctrl+Shift+S` guarda como, `Ctrl+O` abre, `Ctrl+F` busca, `Ctrl+D` duplica, `Ctrl+A` selecciona todo y `Ctrl+Shift+H` ajusta la vista. La lista completa está en **Ayuda → Atajos de teclado**.
- **Deshacer y copiar:** `Ctrl+Z` deshace y `Ctrl+Y` (o `Ctrl+Shift+Z`) rehace, también con los botones de la barra de iconos o el menú **Editar** (hasta 100 pasos; se borran al abrir o crear otro diagrama). `Ctrl+C`, `Ctrl+X` y `Ctrl+V` copian, cortan y pegan los elementos seleccionados con las líneas entre ellos, en cualquier tipo de diagrama. Dentro de un campo de texto estos atajos actúan sobre el texto.

## Estructura

| Archivo | Qué hace |
|---|---|
| `src/App.tsx` | Editor: une el lienzo, los paneles y las ventanas con las partes de abajo |
| `src/editorCore.ts` | Lo que comparten las partes del editor |
| `src/editorMenus.ts` | Menús y barra de iconos |
| `src/start.ts` | Con qué diagrama se abre |
| `src/useOpenProject.ts`, `src/useDocuments.ts` | Proyecto abierto, pestañas y guardado automático; abrir, crear, cerrar y guardar en archivo |
| `src/useNewElements.ts`, `src/useConnections.ts`, `src/useNodeDrag.ts` | Agregar elementos, unirlos con líneas y moverlos |
| `src/useSelection.ts`, `src/useClipboard.ts`, `src/useElementEdits.ts` | Cambios a lo seleccionado, copiar y pegar, y edición desde el panel derecho |
| `src/useSearch.ts`, `src/useShortcuts.ts`, `src/useThemes.ts`, `src/useDialogs.ts` | Búsqueda, atajos de teclado, temas y ventanas abiertas |
| `src/relationWarning.ts` | Aviso cuando la cardinalidad contradice a la FK |
| `src/diagramKinds.ts` | Tipos de diagrama, paleta de cada uno, tamaños y colores de las figuras, tipos de línea |
| `src/NewDiagramDialog.tsx` | Ventana para elegir el tipo de diagrama nuevo |
| `src/TableNode.tsx` | Cómo se dibuja una tabla |
| `src/ShapeNode.tsx` | Figuras de todos los tipos (SVG), edición de texto con doble clic |
| `src/routes.ts` | Camino de las líneas y lugar de su texto, para que no queden detrás de los elementos |
| `src/textPlaces.ts`, `src/useTextPlaces.ts` | Lugar de los textos entre tablas y de los títulos de los marcos cuando algo los taparía |
| `src/swimlanes.ts` | Carriles de un proceso: a cuál pertenece cada paso, orden y acomodo |
| `src/mindmap.ts` | Árbol y acomodo de los mapas mentales |
| `src/gantt.ts`, `src/GanttNode.tsx`, `src/GanttDialog.tsx` | Plan de trabajo: fechas y dependencias, dibujo y editor |
| `src/ClassNode.tsx` | Clase UML |
| `src/DataTableNode.tsx`, `src/DataTableDialog.tsx` | Tabla de datos y su editor |
| `src/dataTable.ts` | Lectura de tablas pegadas y copia para Word |
| `src/translate.ts` | Traducción español ↔ inglés de las tablas de datos |
| `src/LifelineNode.tsx` | Participante de un diagrama de secuencia |
| `src/RelationEdge.tsx` | Línea de relación con símbolos de cardinalidad |
| `src/LinkEdge.tsx` | Líneas de flujo y UML con flechas, triángulos y rombos |
| `src/MessageEdge.tsx` | Mensaje de un diagrama de secuencia |
| `src/Sidebar.tsx` | Paleta de elementos y estilo global |
| `src/PropertiesPanel.tsx` | Edición de la tabla o relación seleccionada |
| `src/ElementPanel.tsx` | Edición de figuras, clases, participantes, líneas y mensajes |
| `src/Inspector.tsx`, `src/format.ts` | Pestañas Estilo, Texto y Organizar del panel derecho, y el formato común de los elementos |
| `src/samples.ts` | Ejemplos de cada tipo de diagrama |
| `src/history.ts` | Historial para deshacer y rehacer |
| `src/Legend.tsx` | Leyenda de colores del diagrama ER |
| `src/lanes.ts` | Carriles para que las relaciones paralelas no se encimen |
| `src/TopBar.tsx` | Barra superior: menús, iconos y aviso de cambios sin guardar |
| `src/ShortcutsDialog.tsx` | Ventana de atajos de teclado |
| `src/sqlImport.ts` | Lector de scripts SQL → tablas y relaciones |
| `src/dialects.ts` | Diferencias entre las bases de datos: tipos, valores por defecto y nombres |
| `src/ImportDialog.tsx` | Ventana de importar SQL |
| `src/layout.ts` | Acomodo automático y lados de las líneas (todos los tipos) |
| `src/ddl.ts` | Generador del script SQL de cada base |
| `src/compare.ts`, `src/CompareDialog.tsx` | Comparación de dos versiones y su script `ALTER TABLE` |
| `src/DdlDialog.tsx` | Ventana para ver, copiar y descargar el SQL |
| `src/io.ts` | Guardar/abrir JSON (valida lo que se abre) y borrador automático |
| `src/fileLinks.ts` | Guardar en el mismo archivo y recordar cuál es el de cada proyecto |
| `src/search.ts`, `src/SearchBox.tsx` | Búsqueda de tablas, columnas y figuras |
| `src/projects.ts` | Proyectos recientes en IndexedDB |
| `src/noteText.ts`, `src/noteDom.ts`, `src/NoteEditor.tsx` | Texto con formato de las notas: datos, lectura del editor y editor con su barra |
| `src/tabs.ts`, `src/TabBar.tsx` | Pestañas de los diagramas abiertos |
| `src/RecentDialog.tsx` | Ventana de proyectos recientes |
| `src/themes.ts` | Estilos incluidos y aplicación de temas |
| `src/tableLook.ts` | Bordes, espacio y colores de las tablas |
| `src/themeStore.ts` | Temas propios: guardar, exportar e importar |
| `src/ThemeDialog.tsx`, `src/TableLookSection.tsx` | Editor de temas y panel de bordes |
| `src/sketch.tsx` | Trazo a mano del modo Bosquejo |
| `src/arrange.ts` | Formas de organizar el diagrama |
| `src/OrganizeDialog.tsx` | Ventana de organizar |
| `src/MiniDiagram.tsx` | Miniatura de un diagrama |
| `src/render.ts` | Convierte el lienzo en SVG o imagen |
| `src/pdf.ts` | Genera el PDF |
| `src/drawio.ts` | Genera el XML de draw.io |
| `src/drawioImport.ts`, `src/drawioCells.ts`, `src/xml.ts` | Lectura de archivos de draw.io |
| `src/mermaid.ts`, `src/mermaidFlow.ts` | Genera el texto de Mermaid |
| `src/mermaidImport.ts`, `src/MermaidDialog.tsx` | Lectura de diagramas de Mermaid |
| `src/openers.ts` | Reconoce el formato del archivo que se abre |
| `src/ExportDialog.tsx` | Ventana de exportar |
| `src/imageImport.ts` | Lectura de una imagen con la API de Claude |
| `src/ImageDialog.tsx` | Ventana de convertir imagen |
| `src/ErrorBoundary.tsx` | Pantalla de recuperación si algo falla |
| `src/useRowOffsets.ts`, `src/useEscape.ts`, `src/useCopy.ts` | Utilidades de React |
| `src/editor.test.ts`, `src/kinds.test.ts`, `src/dataTable.test.ts`, `src/themes.test.ts`, `src/tabs.test.ts`, `src/noteText.test.ts`, `src/dialects.test.ts`, `src/compare.test.ts`, `src/mermaid.test.ts`, `src/drawioImport.test.ts`, `src/textPlaces.test.ts` | Pruebas automáticas |
| `src/types.ts` | Tipos y valores por defecto |

## Licencia

[MIT](LICENSE): puedes usar, modificar y compartir el código, conservando el aviso de la licencia.
