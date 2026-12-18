# Anime1v - Desktop Experience (Versión Andrik)

¡Bienvenido a la versión definitiva de tu aplicación de Anime! Esta versión ha sido optimizada para ofrecer una experiencia premium, rápida y organizada.

## 🚀 Nuevas Funcionalidades y Mejoras

### 1. Interfaz Visual Premium
- **Diseño Glassmorphism**: Una interfaz moderna con transparencias, efectos de desenfoque y animaciones fluidas.
- **Modo Oscuro Integrado**: Optimizado para largas sesiones de maratón sin fatiga visual.
- **Sidebar de Navegación**: Acceso rápido a Inicio, Explorar, Historial y Descargas.

### 2. Motor de Búsqueda Avanzado
- **Paridad con AnimeFLV**: El buscador de AnimeFLV ahora usa su API interna, ofreciendo los mismos resultados exactos que la página web oficial.
- **Sección "Explorar" (A-Z)**: Nueva pestaña dedicada para navegar por orden alfabético. 
    - Soporte para letras de la A a la Z.
    - Soporte para caracteres especiales y números (#).
    - Filtros estrictos para que solo veas lo que buscas.
- **Paginación**: Los resultados ya no se amontonan. Ahora puedes navegar página por página (12 resultados por vez) de forma organizada.

### 3. Gestión de Historial y Seguimiento
- **Historial Inteligente**: Registro persistente de todo lo que has visto.
    - Opción para borrar animes individuales o limpiar todo el historial.
    - Orden automático (lo más reciente arriba).
- **Seguimiento de Episodios**: Los capítulos que ya viste aparecerán marcados con un icono de verificado (`✓`) y un borde resaltado para que nunca pierdas el hilo.

### 4. Sistema de Descargas
- **Gestión en Tiempo Real**: Barra de progreso visual para cada descarga.
- **Identificación de Fuente**: Indica claramente de qué proveedor (AnimeFLV, AnimeAV1, etc.) proviene cada descarga.
- **Persistencia**: El sistema recuerda tus descargas activas durante la sesión.

### 5. Experiencia de Usuario (UX)
- **Carga Inicial**: La pantalla de inicio ya no está vacía; ahora carga automáticamente recomendaciones populares al abrir la app.
- **Refresco de Proveedor**: Si cambias de proveedor (ej: de AnimeFLV a AnimeAV1), la pantalla se actualiza instantáneamente con el nuevo contenido.
- **Bypass de Imágenes**: Corrección técnica que permite ver todas las portadas de los animes sin bloqueos por parte de los servidores externos.

---

## 🛠️ Detalles Técnicos
- **Base**: Electron + Vite + JavaScript Vanilla.
- **Persistencia**: `localStorage` para historial, vistos y configuración de proveedor.
- **Seguridad**: Inyección de `Referer` personalizada para saltar bloqueos de imágenes.
- **APIs**: Integración híbrida entre Scraping avanzado y APIs internas de proveedores.

**Desarrollado con ❤️ para Andrik.**
