import { cartService } from "../services/cart.service.js";
import { respond } from "../utils/response.util.js";

/*
 * La versión del carrito va en data.version. No se manda como ETag a propósito: el navegador
 * cachearía el GET con ella y, como las plazas libres o los precios cambian sin que cambie la
 * versión, podría devolver un carrito con disponibilidad antigua (304).
 */
const respondCart = respond;

// El carrito siempre es el del usuario de la sesión (req.user), nunca sale de la URL ni del body.
export const cartController = {
  async get(req, res, next) {
    try {
      const data = await cartService.get(req.user.id);
      return respondCart(res, 200, "Carrito obtenido correctamente", data);
    } catch (error) {
      return next(error);
    }
  },

  async addItem(req, res, next) {
    try {
      const { created, cart } = await cartService.addItem(req.user.id, req.body);
      return created
        ? respondCart(res, 201, "Salida añadida al carrito", cart)
        : respondCart(res, 200, "Ya estaba en el carrito: se ha sumado la cantidad", cart);
    } catch (error) {
      return next(error);
    }
  },

  async updateItem(req, res, next) {
    try {
      const data = await cartService.updateItem(req.user.id, req.params.id, req.body, req.expectedVersion);
      return respondCart(res, 200, "Carrito actualizado", data);
    } catch (error) {
      return next(error);
    }
  },

  async removeItem(req, res, next) {
    try {
      const data = await cartService.removeItem(req.user.id, req.params.id, req.expectedVersion);
      return respondCart(res, 200, "Salida quitada del carrito", data);
    } catch (error) {
      return next(error);
    }
  },

  async clear(req, res, next) {
    try {
      const data = await cartService.clear(req.user.id, req.expectedVersion);
      return respondCart(res, 200, "Carrito vaciado", data);
    } catch (error) {
      return next(error);
    }
  }
};
