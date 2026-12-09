import { shopRepository } from "../repositories/shop.repository.js";
import { commentRepository } from "../repositories/comment.repository.js";
import { wishlistRepository } from "../repositories/wishlist.repository.js";
import { AppError } from "../utils/app-error.js";
import { DIFFICULTIES, SURFACES } from "../schemas/shop.schema.js";

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 9;

/** "facil,media" -> ["facil", "media"]. Si algún valor no está permitido, responde 400. */
function parseList(raw, allowed, name) {
  if (!raw) return [];
  const values = [...new Set(raw.split(",").map((value) => value.trim()).filter(Boolean))];
  const invalid = values.filter((value) => !allowed.includes(value));
  if (invalid.length) {
    throw new AppError(`Valor no válido en ${name}: ${invalid.join(", ")}`, 400);
  }
  return values;
}

/** Los slugs de categoría, guía y localización son libres, pero se limpian y se separan. */
function parseSlugList(raw) {
  if (!raw) return [];
  return [...new Set(raw.split(",").map((value) => value.trim().toLowerCase()).filter(Boolean))];
}

export const toRouteCard = (row) => ({
  _id: row._id,
  title: row.title,
  slug: row.slug,
  description: row.description,
  difficulty: row.difficulty,
  surface: row.surface,
  distanceKm: Number(row.distanceKm),
  estimatedMinutes: row.estimatedMinutes,
  startPoint: row.startPoint,
  host: row.hostSlug ? { name: row.hostName, slug: row.hostSlug } : null,
  category: row.categorySlug ? { name: row.categoryName, slug: row.categorySlug } : null,
  location: row.locationSlug
    ? {
        city: row.locationCity,
        country: row.locationCountry,
        slug: row.locationSlug,
        latitude: row.locationLatitude === null ? null : Number(row.locationLatitude),
        longitude: row.locationLongitude === null ? null : Number(row.locationLongitude),
      }
    : null,
  image: row.imageUrl ? { url: row.imageUrl, alt: row.imageAlt } : null,
  minPrice: row.minPrice === null ? null : Number(row.minPrice),
});

export const shopService = {
  async getCategories() {
    return shopRepository.findActiveCategories();
  },

  async getHosts() {
    return shopRepository.findActiveHosts();
  },

  async getLocations() {
    return shopRepository.findActiveLocations();
  },

  async getRoutes(query) {
    const page = query.page ?? DEFAULT_PAGE;
    const limit = query.limit ?? DEFAULT_LIMIT;

    if (query.distanceMin !== undefined && query.distanceMax !== undefined && query.distanceMin > query.distanceMax) {
      throw new AppError("distanceMin no puede ser mayor que distanceMax", 400);
    }
    if (query.priceMin !== undefined && query.priceMax !== undefined && query.priceMin > query.priceMax) {
      throw new AppError("priceMin no puede ser mayor que priceMax", 400);
    }

    const filters = {
      search: query.search ?? "",
      categories: parseSlugList(query.category),
      hosts: parseSlugList(query.host),
      locations: parseSlugList(query.location),
      difficulties: parseList(query.difficulty, DIFFICULTIES, "difficulty"),
      surfaces: parseList(query.surface, SURFACES, "surface"),
      distanceMin: query.distanceMin,
      distanceMax: query.distanceMax,
      priceMin: query.priceMin,
      priceMax: query.priceMax,
      sort: query.sort ?? "recent",
      page,
      limit,
    };

    const { rows, total } = await shopRepository.findRoutes(filters);

    return {
      items: rows.map(toRouteCard),
      pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  },

  async getRouteDepartures(slug) {
    const row = await shopRepository.findRouteBySlug(slug);
    if (!row) throw new AppError("Ruta no encontrada", 404);

    const departures = await shopRepository.findAvailableDepartures(row._id);
    return departures.map((departure) => ({
      ...departure,
      price: Number(departure.price),
      seatsLeft: departure.capacity - departure.bookedParticipants - departure.reservedParticipants,
    }));
  },

  async getRouteDetail(slug) {
    const row = await shopRepository.findRouteBySlug(slug);
    if (!row) throw new AppError("Ruta no encontrada", 404);

    const [images, departures, rating, wishlistCount] = await Promise.all([
      shopRepository.findRouteImages(row._id),
      shopRepository.findAvailableDepartures(row._id),
      commentRepository.statsByRoute(row._id),
      wishlistRepository.countByRoute(row._id),
    ]);

    return {
      ...toRouteCard(row),
      images,
      rating,
      wishlistCount,
      departures: departures.map((departure) => ({
        ...departure,
        price: Number(departure.price),
        seatsLeft: departure.capacity - departure.bookedParticipants - departure.reservedParticipants,
      })),
    };
  },
};
