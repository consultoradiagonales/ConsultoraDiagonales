/**
 * RADIOGRAFIA-FLUJO-ACCESO.JS
 * Maestro de control de acceso para radiografías PRIVADAS vs PUBLICAS
 * Consultora Diagonales | Paleta CODEX
 * 
 * Este script debe ejecutarse ANTES de intentar cargar una radiografía.
 * 
 * USO:
 * const flujo = new RadiografiaFlujoAcceso();
 * flujo.manejarClickRadiografia(radiografiaId, titulo, estado);
 */

class RadiografiaFlujoAcceso {
  constructor() {
    this.radiografiasData = {}; // Cache de radiografías
    this.init();
  }

  init() {
    // Event listener para clicks en radiografías
    document.addEventListener('click', (e) => {
      const card = e.target.closest('[data-radiografia-id]');
      if (card) {
        e.preventDefault();
        const radiografiaId = card.dataset.radiografiaId;
        const titulo = card.dataset.radiografiaTitulo || 'Radiografía';
        const estado = card.dataset.radiografiaEstado || 'PUBLICO';
        
        this.manejarClickRadiografia(radiografiaId, titulo, estado);
      }
    });

    // Escuchar cuando acceso es aprobado
    window.addEventListener('radiografia-acceso-aprobado', (e) => {
      this.abrirVisor(e.detail.radiografiaId);
    });

    console.log('✓ RadiografiaFlujoAcceso inicializado');
  }

  /**
   * MÉTODO PRINCIPAL: Validar si radiografía es PRIVADA o PUBLICA
   * y actuar en consecuencia
   */
  manejarClickRadiografia(radiografiaId, titulo, estado) {
    console.log(`📋 Click en radiografía: ${titulo} (${estado})`);

    // CASO 1: RADIOGRAFÍA PÚBLICA → Abrir directamente
    if (estado === 'PUBLICO' || estado === 'PUBLIC') {
      console.log('✓ Radiografía pública → Abriendo visor');
      this.abrirVisor(radiografiaId);
      return;
    }

    // CASO 2: RADIOGRAFÍA PRIVADA → Validar acceso
    if (estado === 'PRIVADO' || estado === 'PRIVATE') {
      console.log('🔐 Radiografía privada → Validando acceso');
      this.validarAccesoPrivado(radiografiaId, titulo);
      return;
    }

    console.warn('⚠ Estado desconocido:', estado);
  }

  /**
   * VALIDAR ACCESO A RADIOGRAFÍA PRIVADA
   */
  validarAccesoPrivado(radiografiaId, titulo) {
    // Verificar si ya tiene token guardado
    const token = SolicitudDatosPopup.verificarAcceso(radiografiaId);

    if (token) {
      console.log('✓ Token válido en localStorage → Abriendo visor');
      this.abrirVisor(radiografiaId);
      return;
    }

    console.log('❌ Sin token → Mostrando popup de solicitud');
    
    // Mostrar popup de solicitud
    new SolicitudDatosPopup(radiografiaId, titulo, 'PRIVADO');
  }

  /**
   * ABRIR EL VISOR DE RADIOGRAFÍAS
   * Este es el punto de conexión con tu visor existente
   */
  abrirVisor(radiografiaId) {
    console.log(`📂 Abriendo visor para radiografía: ${radiografiaId}`);

    // La página heredada consulta report-access, que conserva la validación.
    const url = new URL('/radiografias/ver.html', window.location.origin);
    url.searchParams.set('report', radiografiaId);
    window.location.assign(url.href);
  }

  /**
   * BONUS: Método para pre-cargar metadata de radiografías
   * Útil si tienes un API endpoint
   */
  async cargarMetadataRadiografias() {
    try {
      const response = await fetch('/api/radiografias');
      const data = await response.json();
      this.radiografiasData = data;
      console.log('✓ Metadata de radiografías cargada', data);
    } catch (error) {
      console.warn('⚠ No se pudo cargar metadata:', error);
    }
  }

  /**
   * BONUS: Cerrar sesión / Limpiar acceso
   */
  logout(radiografiaId) {
    SolicitudDatosPopup.limpiarToken(radiografiaId);
    console.log(`🔓 Token limpiado para radiografía: ${radiografiaId}`);
  }
}

// INICIALIZAR GLOBALMENTE
window.radiografiaFlujo = new RadiografiaFlujoAcceso();

// Exportar para debug
window.RadiografiaFlujoAcceso = RadiografiaFlujoAcceso;
