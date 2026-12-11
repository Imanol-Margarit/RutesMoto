import swaggerJsdoc from "swagger-jsdoc";

const definition = {
  openapi: "3.0.3",
  info: {
    title: "Moto Routes API",
    version: "1.0.0",
    description: "API de rutas de moto, salidas y sus imágenes. Las respuestas tienen success, message y data (o errors si hay fallos)."
  },
  servers: [{ url: "http://localhost:3000", description: "Desarrollo" }],
  tags: [
    { name: "Sistema", description: "Estado de la API" },
    { name: "Rutas", description: "Rutas de moto" },
    { name: "Imágenes", description: "Imágenes de rutas, guías, categorías, localizaciones y usuarios" },
    { name: "Salidas", description: "Salidas programadas de una ruta" },
    { name: "Guías", description: "Guías que organizan las rutas" },
    { name: "Categorías", description: "Tipos de ruta: curvas, paisaje, off-road..." },
    { name: "Localizaciones", description: "Ciudad, región y país de cada ruta" },
    { name: "Usuarios", description: "Cuentas de usuario, con rol y contraseña" },
    { name: "Roles", description: "Roles de usuario" },
    { name: "Comentarios", description: "Opiniones y valoraciones de los usuarios sobre una ruta" },
    { name: "Lista de deseos", description: "Rutas guardadas por el usuario logueado" },
    { name: "Carrito", description: "Carrito del usuario logueado: salidas concretas y plazas" },
    { name: "Checkout", description: "Compra del carrito: pedido, líneas, pago (simulado) y reservas" },
    { name: "Pedidos", description: "Gestión de pedidos del panel (solo lectura). Admin: todos; host: los de sus rutas" },
    { name: "Reservas", description: "Reservas (tickets) generadas en el checkout" },
    { name: "Pagos", description: "Pago de un pedido con Stripe (PaymentIntents). Solo rol user" }
  ],
  components: {
    securitySchemes: {
      cookieAuth: { type: "apiKey", in: "cookie", name: "access_token" }
    },
    schemas: {
      CartItemInput: {
        type: "object",
        required: ["departureId"],
        additionalProperties: false,
        properties: {
          departureId: { type: "string", format: "uuid" },
          quantity: { type: "integer", minimum: 1, maximum: 20, default: 1, example: 2 }
        }
      },
      CartItemUpdate: {
        type: "object",
        additionalProperties: false,
        description: "Al menos un campo. departureId debe ser otra salida de la misma ruta.",
        properties: {
          departureId: { type: "string", format: "uuid" },
          quantity: { type: "integer", minimum: 1, maximum: 20, example: 3 }
        }
      },
      CommentInput: {
        type: "object",
        required: ["rating", "content"],
        properties: {
          rating: { type: "integer", minimum: 1, maximum: 5, example: 5 },
          content: { type: "string", maxLength: 1000, example: "Curvas espectaculares y buen ritmo de grupo." }
        }
      },
      Route: {
        type: "object",
        properties: {
          _id: { type: "string", format: "uuid" },
          title: { type: "string", maxLength: 120, example: "Puerto de Tarna y Ventana" },
          distanceKm: { type: "number", example: 112.4 },
          difficulty: { type: "string", enum: ["facil", "media", "dificil"] },
          description: { type: "string", nullable: true, maxLength: 500 },
          slug: { type: "string", example: "puerto-de-tarna-y-ventana" },
          surface: { type: "string", enum: ["asfalto", "mixto", "tierra"] },
          startPoint: { type: "string", nullable: true, maxLength: 200 },
          estimatedMinutes: { type: "integer", nullable: true, example: 150 },
          status: { type: "string", enum: ["borrador", "publicada", "archivada"] },
          isActive: { type: "boolean" },
          hostId: { type: "string", format: "uuid", nullable: true },
          categoryId: { type: "string", format: "uuid", nullable: true },
          locationId: { type: "string", format: "uuid", nullable: true },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
          deletedAt: { type: "string", format: "date-time", nullable: true }
        }
      },
      RouteInput: {
        type: "object",
        required: ["title", "distanceKm", "difficulty"],
        additionalProperties: false,
        properties: {
          title: { type: "string", maxLength: 120 },
          distanceKm: { type: "number", minimum: 0, maximum: 9999.99 },
          difficulty: { type: "string", enum: ["facil", "media", "dificil"] },
          description: { type: "string", nullable: true, maxLength: 500 },
          surface: { type: "string", enum: ["asfalto", "mixto", "tierra"] },
          startPoint: { type: "string", nullable: true, maxLength: 200 },
          estimatedMinutes: { type: "integer", nullable: true, minimum: 1 },
          status: { type: "string", enum: ["borrador", "publicada", "archivada"] },
          isActive: { type: "boolean" },
          hostId: { type: "string", format: "uuid", nullable: true },
          categoryId: { type: "string", format: "uuid", nullable: true },
          locationId: { type: "string", format: "uuid", nullable: true }
        }
      },
      RouteStatusInput: {
        type: "object",
        required: ["status"],
        additionalProperties: false,
        properties: {
          status: { type: "string", enum: ["borrador", "publicada", "archivada"] }
        }
      },
      Departure: {
        type: "object",
        properties: {
          _id: { type: "string", format: "uuid" },
          routeId: { type: "string", format: "uuid" },
          slug: { type: "string", example: "puerto-de-tarna-y-ventana-2026-11-14" },
          startDatetime: { type: "string", format: "date-time" },
          endDatetime: { type: "string", format: "date-time" },
          capacity: { type: "integer", example: 12 },
          bookedParticipants: { type: "integer", example: 3 },
          reservedParticipants: { type: "integer", example: 1, description: "Apartadas por checkouts pendientes de pago" },
          price: { type: "number", example: 45 },
          status: { type: "string", enum: ["scheduled", "full", "cancelled", "completed"] },
          isActive: { type: "boolean" },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
          deletedAt: { type: "string", format: "date-time", nullable: true },
          route: {
            type: "object",
            nullable: true,
            description: "Ruta a la que pertenece la salida",
            properties: {
              _id: { type: "string", format: "uuid" },
              title: { type: "string" },
              slug: { type: "string" }
            }
          }
        }
      },
      DepartureInput: {
        type: "object",
        required: ["routeId", "startDatetime", "endDatetime", "capacity"],
        additionalProperties: false,
        properties: {
          routeId: { type: "string", format: "uuid" },
          startDatetime: { type: "string", format: "date-time", example: "2026-11-14T09:00:00+01:00" },
          endDatetime: { type: "string", format: "date-time", example: "2026-11-14T18:00:00+01:00" },
          capacity: { type: "integer", minimum: 1 },
          bookedParticipants: { type: "integer", minimum: 0 },
          price: { type: "number", minimum: 0, maximum: 999999.99 },
          status: { type: "string", enum: ["scheduled", "full", "cancelled", "completed"] },
          isActive: { type: "boolean" }
        }
      },
      RouteImage: {
        type: "object",
        properties: {
          _id: { type: "string", format: "uuid" },
          routeId: { type: "string", format: "uuid" },
          imageUrl: { type: "string", format: "uri" },
          altText: { type: "string", nullable: true },
          position: { type: "integer", example: 0 },
          isCover: { type: "boolean", description: "Imagen principal de la ruta (solo una)" },
          createdAt: { type: "string", format: "date-time" }
        }
      },
      RouteImageInput: {
        type: "object",
        required: ["imageUrl"],
        additionalProperties: false,
        properties: {
          imageUrl: { type: "string", format: "uri", maxLength: 500 },
          altText: { type: "string", nullable: true, maxLength: 200 },
          position: { type: "integer", minimum: 0 },
          isCover: { type: "boolean" }
        }
      },
      RouteImageUpdate: {
        type: "object",
        additionalProperties: false,
        description: "Al menos un campo",
        properties: {
          imageUrl: { type: "string", format: "uri", maxLength: 500 },
          altText: { type: "string", nullable: true, maxLength: 200 },
          position: { type: "integer", minimum: 0 },
          isCover: { type: "boolean" }
        }
      },
      Host: {
        type: "object",
        properties: {
          _id: { type: "string", format: "uuid" },
          userId: { type: "string", format: "uuid", nullable: true },
          name: { type: "string", maxLength: 100, example: "Lucía Ruta Norte" },
          slug: { type: "string", example: "lucia-ruta-norte" },
          biography: { type: "string", nullable: true, maxLength: 1000 },
          status: { type: "string", enum: ["active", "inactive", "suspended"] },
          isActive: { type: "boolean" },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
          deletedAt: { type: "string", format: "date-time", nullable: true }
        }
      },
      HostInput: {
        type: "object",
        required: ["name"],
        additionalProperties: false,
        properties: {
          userId: { type: "string", format: "uuid", nullable: true },
          name: { type: "string", maxLength: 100 },
          biography: { type: "string", nullable: true, maxLength: 1000 },
          status: { type: "string", enum: ["active", "inactive", "suspended"] },
          isActive: { type: "boolean" }
        }
      },
      CategoryInput: {
        type: "object",
        required: ["name"],
        additionalProperties: false,
        properties: {
          name: { type: "string", maxLength: 60, example: "Curvas" },
          description: { type: "string", nullable: true, maxLength: 500 },
          isActive: { type: "boolean" }
        }
      },
      LocationInput: {
        type: "object",
        required: ["city", "country"],
        additionalProperties: false,
        properties: {
          city: { type: "string", maxLength: 100, example: "Oviedo" },
          region: { type: "string", nullable: true, maxLength: 100 },
          country: { type: "string", maxLength: 100, example: "España" },
          address: { type: "string", nullable: true, maxLength: 255 },
          postalCode: { type: "string", nullable: true, maxLength: 20 },
          latitude: { type: "number", nullable: true, minimum: -90, maximum: 90 },
          longitude: { type: "number", nullable: true, minimum: -180, maximum: 180 },
          status: { type: "string", enum: ["active", "inactive"] },
          isActive: { type: "boolean" }
        }
      },
      UserCreate: {
        type: "object",
        required: ["roleId", "firstName", "lastName", "email", "password"],
        additionalProperties: false,
        properties: {
          roleId: { type: "string", format: "uuid" },
          firstName: { type: "string", maxLength: 100, example: "Marcos" },
          lastName: { type: "string", maxLength: 150, example: "Motero" },
          email: { type: "string", format: "email", maxLength: 150 },
          password: { type: "string", minLength: 8, maxLength: 100 },
          avatarUrl: { type: "string", format: "uri", nullable: true, maxLength: 500 },
          isActive: { type: "boolean" }
        }
      },
      UserUpdate: {
        type: "object",
        additionalProperties: false,
        description: "Al menos un campo. La contraseña es opcional.",
        properties: {
          roleId: { type: "string", format: "uuid" },
          firstName: { type: "string", maxLength: 100 },
          lastName: { type: "string", maxLength: 150 },
          email: { type: "string", format: "email", maxLength: 150 },
          password: { type: "string", minLength: 8, maxLength: 100 },
          avatarUrl: { type: "string", format: "uri", nullable: true, maxLength: 500 },
          isActive: { type: "boolean" }
        }
      },
      RoleInput: {
        type: "object",
        required: ["name"],
        additionalProperties: false,
        properties: {
          name: { type: "string", maxLength: 50, example: "host" },
          description: { type: "string", nullable: true, maxLength: 500 },
          isActive: { type: "boolean" }
        }
      },
      Category: {
        type: "object",
        properties: {
          _id: { type: "string", format: "uuid" },
          name: { type: "string", example: "Curvas" },
          slug: { type: "string", example: "curvas" },
          description: { type: "string", nullable: true },
          isActive: { type: "boolean" },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
          deletedAt: { type: "string", format: "date-time", nullable: true }
        }
      },
      Location: {
        type: "object",
        properties: {
          _id: { type: "string", format: "uuid" },
          city: { type: "string", example: "Oviedo" },
          region: { type: "string", nullable: true, example: "Asturias" },
          country: { type: "string", example: "España" },
          slug: { type: "string", example: "oviedo-espana" },
          address: { type: "string", nullable: true },
          postalCode: { type: "string", nullable: true },
          latitude: { type: "number", nullable: true },
          longitude: { type: "number", nullable: true },
          status: { type: "string", enum: ["active", "inactive"] },
          isActive: { type: "boolean" },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
          deletedAt: { type: "string", format: "date-time", nullable: true }
        }
      },
      User: {
        type: "object",
        description: "Nunca incluye la contraseña",
        properties: {
          _id: { type: "string", format: "uuid" },
          roleId: { type: "string", format: "uuid" },
          firstName: { type: "string", example: "Marcos" },
          lastName: { type: "string", example: "Motero" },
          email: { type: "string", format: "email" },
          avatarUrl: { type: "string", nullable: true },
          isActive: { type: "boolean" },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
          deletedAt: { type: "string", format: "date-time", nullable: true }
        }
      },
      Role: {
        type: "object",
        properties: {
          _id: { type: "string", format: "uuid" },
          name: { type: "string", example: "host" },
          slug: { type: "string", example: "host" },
          description: { type: "string", nullable: true },
          isActive: { type: "boolean" },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
          deletedAt: { type: "string", format: "date-time", nullable: true }
        }
      },
      EntityImage: {
        type: "object",
        description: "Imagen de cualquier entidad (las rutas usan la misma forma)",
        properties: {
          _id: { type: "string", format: "uuid" },
          parentId: { type: "string", format: "uuid", description: "Id de la entidad a la que pertenece" },
          imageUrl: { type: "string", format: "uri" },
          altText: { type: "string", nullable: true },
          position: { type: "integer", example: 0 },
          isCover: { type: "boolean", description: "Imagen principal (solo una por entidad)" },
          createdAt: { type: "string", format: "date-time" }
        }
      },
      Error: {
        type: "object",
        properties: {
          success: { type: "boolean", example: false },
          message: { type: "string", example: "Error de validación" },
          errors: {
            type: "array",
            items: {
              type: "object",
              properties: {
                field: { type: "string", example: "distanceKm" },
                message: { type: "string", example: "La distancia debe estar entre 0 y 9999.99" }
              }
            }
          }
        }
      }
    },
    parameters: {
      IfMatch: {
        name: "If-Match", in: "header", required: true, schema: { type: "string", example: "3" },
        description: "Versión del carrito que estás viendo (data.version). Si no coincide, 409."
      },
      IdempotencyKey: {
        name: "Idempotency-Key", in: "header", required: true,
        schema: { type: "string", minLength: 8, maxLength: 100, example: "3f1c2a9e-7b4d-4e8a-9c1f-2d5e6a7b8c9d" },
        description: "Clave única por acción. Si se repite, se devuelve la respuesta guardada sin repetir la operación."
      },
      HostId: { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" }, description: "Id del guía" },
      CategoryId: { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" }, description: "Id de la categoría" },
      LocationId: { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" }, description: "Id de la localización" },
      UserId: { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" }, description: "Id del usuario" },
      RoleId: { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" }, description: "Id del rol" },
      Sku: { name: "sku", in: "path", required: true, schema: { type: "string" }, description: "SKU de la salida (DEPARTURE-...)" },
      RouteId: { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" }, description: "Id de la ruta" },
      DepartureId: { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" }, description: "Id de la salida" },
      ImageId: { name: "imageId", in: "path", required: true, schema: { type: "string", format: "uuid" }, description: "Id de la imagen" },
      Slug: { name: "slug", in: "path", required: true, schema: { type: "string" }, description: "Slug (URL amigable)" }
    },
    responses: {
      ValidationError: {
        description: "Error de validación",
        content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } }
      },
      NotFound: {
        description: "No encontrado",
        content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } }
      }
    }
  }
};

export const swaggerSpec = swaggerJsdoc({
  definition,
  apis: ["./src/app.js", "./src/routes/*.js"]
});
