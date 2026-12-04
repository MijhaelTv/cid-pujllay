// Error esperado por reglas del negocio (se responde con su mensaje, sin ser una falla del servidor)
class ErrorNegocio extends Error {
  constructor(mensaje, estado = 400) {
    super(mensaje);
    this.estado = estado;
  }
}
module.exports = { ErrorNegocio };
