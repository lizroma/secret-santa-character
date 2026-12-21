# Secret Santa Character — wishlists y juego del equipo

Juego en tiempo real para revelar a tu Secret Santa. Es una app web estática (HTML + JS, sin instalar nada):
se publica en GitHub Pages y usa una base de datos gratuita de Firebase para que todos vean lo mismo al instante.

## Cómo se juega

- **El host** abre `host.html` en su laptop y la proyecta. El host **no juega** desde esa pantalla: la controla.
  Si el host también quiere jugar, entra como participante desde su celular (`index.html`).
- **Cada participante** entra desde su celular con el código de sala y su nombre, y sube **su tarjeta**:
  foto del personaje (cualquier tamaño o proporción), nombre del personaje y a quién le toca su regalo.
- Cuando todas las tarjetas están listas, el host elige quién empieza y pulsa **Empezar**.
- En cada ronda aparece la foto y el nombre del personaje. Todos votan quién creen que es (solo se puede elegir
  entre quienes siguen en juego; quien presenta no vota). Suman puntos por certeza y por rapidez.
- Cuando todos votaron, se revela con animación a quién le tocaba el regalo. En la pantalla grande se ve **solo el nombre**;
  los aciertos, la rapidez y el ranking aparecen al pulsar **Ver ranking**.
- La persona revelada sale de las opciones, su avatar cambia por la foto de su personaje y es la siguiente en presentar.
- Al final hay podio. **Jugar de nuevo** regresa a la sala conservando las tarjetas.

Puntos: acierto = 500 + hasta 500 por rapidez (los primeros 20 segundos).

## Controles del host en el celular

Quien crea la sala (o toca **Soy el host** en el apartado Juego y escribe el PIN) puede elegir quién empieza,
iniciar, revelar, ver el ranking y pasar de ronda desde su celular. Así juega y vota en privado, y `host.html`
queda solo como pantalla para proyectar (sus botones también siguen funcionando).

## Listas de deseos

- La sala se puede crear días antes desde `index.html` (**Crear una sala nueva**, con PIN, fecha y presupuesto). No hace falta que el host tenga nada abierto.
- Cada quien entra con el código y su nombre: tiene el apartado **Listas** y el apartado **Juego**. Llenar la lista es opcional.
- El host puede eliminar la sala (con su PIN) desde Listas o desde `host.html`.

## Paso 1: crear la base de datos gratuita (Firebase), una sola vez

1. Entra a <https://console.firebase.google.com> con tu cuenta personal y crea un proyecto (puedes desactivar Analytics).
2. **Build → Realtime Database → Crear base de datos**. Elige la región y empieza en modo bloqueado.
3. Pestaña **Reglas**: pega el contenido de `database.rules.json` y publica.
4. **Configuración del proyecto** (engrane) → **Tus apps** → **</>** (Web): registra una app y copia los valores de `firebaseConfig`
   (incluye `databaseURL`).
5. Pégalos en `config.js`.

Las fotos se reducen a ~480 px y se guardan comprimidas dentro de la misma base de datos, así que **no necesitas Firebase Storage ni plan de pago**.

> La `apiKey` de Firebase para web no es secreta. Las reglas dejan leer y escribir a quien tenga el enlace y el código de sala:
> está bien para un juego de oficina, pero no guardes nada sensible. Borra el proyecto cuando termine la dinámica.

## Paso 2: publicarlo en GitHub Pages

1. Crea un repositorio en tu cuenta personal de GitHub y sube todos estos archivos a la raíz.
2. **Settings → Pages → Build and deployment → Deploy from a branch → `main` / `(root)` → Save**.
3. En un minuto tendrás `https://TU-USUARIO.github.io/NOMBRE-DEL-REPO/`.
4. El host abre `.../host.html`, escribe un **código de sala** y un **PIN** (la primera vez crea la sala; después sirve para volver a entrar).
5. En la sala de espera hay un botón **Copiar enlace**: mándalo al equipo. Ya trae el código de sala puesto.

## Notas

- Si alguien se equivoca o no puede votar, el host puede pulsar **Revelar ya**. En la sala de espera puede **quitar** (✕) a un participante.
- Cada persona debe elegir a alguien distinto como su regalado, y nadie puede repetirse: si no, el botón de empezar avisa.
- Los votos no son seguridad fuerte: quien sepa abrir las herramientas del navegador podría verlos.
- Con `config.js` vacío la app corre en **modo local** (todo vive en un solo navegador): sirve para probarla abriendo varias pestañas.

## Probarlo en local

```bash
python3 -m http.server 8000
# host:         http://localhost:8000/host.html
# participantes: http://localhost:8000/index.html
```

## Archivos

- `index.html` + `app.js`: celular del participante.
- `host.html` + `host.js`: pantalla de el host (proyección).
- `wishlist.js`: listas de deseos.
- `hostctl.js`: acciones del host (celular y pantalla grande).
- `game.js`: lógica del juego (rondas, opciones, puntos, marcador).
- `common.js`, `styles.css`: piezas compartidas y estilo navideño.
- `data.js`, `config.js`, `database.rules.json`: conexión con Firebase.
