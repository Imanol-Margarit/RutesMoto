import "dotenv/config";
import fs from "node:fs";
import { pool, closeDB } from "../config/db.js";
import { generateSlug } from "../utils/slug.util.js";
import { buildSku } from "../utils/sku.util.js";
import { randomUUID } from "node:crypto";
import { hashPassword } from "../utils/password.util.js";

// Estructura de las tablas (sin datos).
const schemaSql = fs.readFileSync(new URL("../../db/moto_routes_schema.sql", import.meta.url), "utf8");

const picsum = (seed, w, h) => `https://picsum.photos/seed/${seed}/${w}/${h}`;
// const MOTO_ROUTES =[
//   "https://zontesmalaga.com/wp-content/uploads/2025/02/ruta-moto-1_baja-1170x558.jpg",
//   "https://unik.es/wp-content/uploads/2023/05/rutas-en-moto-para-hacer-en-verano.jpg",
//   "https://media.traveler.es/photos/659d39b3eb08b5df692d8faa/16:9/w_1920,c_limit/canary-ride-1G0nhKi5etM-unsplash.jpg",

// ]

// Inserta una fila (columnas en snake_case) y devuelve su id.
async function insert(table, data) {
  const columns = Object.keys(data);
  const placeholders = columns.map((_, index) => `$${index + 1}`).join(", ");
  const { rows } = await pool.query(
    `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${placeholders}) RETURNING id`,
    columns.map((column) => data[column])
  );
  return rows[0].id;
}

const ROLES = [
  { name: "admin", slug: "admin", description: "Administrador del panel: gestiona todo el catálogo", is_active: true },
  { name: "host", slug: "host", description: "Guía que organiza rutas y salidas", is_active: true },
  { name: "user", slug: "user", description: "Usuario registrado que consulta las rutas", is_active: true }
];

const CATEGORIES = [
  { name: "Curvas", description: "Carreteras con muchas curvas y horquillas", is_active: true },
  { name: "Paisaje", description: "Rutas con vistas y paisajes destacados", is_active: true },
  { name: "Off-road", description: "Tramos de tierra o pista", is_active: true },
  { name: "Costa", description: "Recorridos junto al mar", is_active: true },
  { name: "Aventura", description: "Pistas, tierra y tramos exigentes", is_active: true },
  { name: "Histórica", description: "Pueblos con murallas, castillos y patrimonio", is_active: true },
  { name: "Nocturna", description: "Recorridos para salir al atardecer", is_active: true },
  { name: "Familiar", description: "Carreteras tranquilas y paradas cortas", is_active: true }
];

// user_id se rellena después: solo Lucía tiene cuenta de usuario con rol host.
const HOSTS = [
  { key: "lucia", name: "Lucía Ruta Norte", biography: "Guía especializada en puertos de montaña del norte peninsular. Organiza salidas de fin de semana desde Asturias.", status: "active", is_active: true },
  { key: "javier", name: "Javier Motoviaje", biography: "Organiza salidas de fin de semana por el Mediterráneo y el interior, con paradas para comer.", status: "active", is_active: true },
  { key: "carmen", name: "Carmen Sierra Tours", biography: "Rutas tranquilas para principiantes con paradas gastronómicas. Temporalmente sin salidas.", status: "suspended", is_active: true },
  { key: "ana", name: "Ana Motoviaje", biography: "Salidas de fin de semana por la sierra y los pueblos del interior, con paradas para comer.", status: "active", is_active: true },
  { key: "pablo", name: "Pablo Costa Ruta", biography: "Rutas junto al mar y nocturnas, pensadas para grupos pequeños.", status: "active", is_active: true }
];

const LOCATIONS = [
  { key: "oviedo", city: "Oviedo", region: "Asturias", country: "España", address: "Plaza de la Catedral, s/n", postal_code: "33003", latitude: 43.361400, longitude: -5.859300 },
  { key: "ronda", city: "Ronda", region: "Andalucía", country: "España", address: "Plaza de España, 1", postal_code: "29400", latitude: 36.746200, longitude: -5.161300 },
  { key: "nijar", city: "Níjar", region: "Andalucía", country: "España", address: "Calle Real, 10", postal_code: "04150", latitude: 36.971900, longitude: -2.191400 },
  { key: "olot", city: "Olot", region: "Cataluña", country: "España", address: "Plaza Clarà, 2", postal_code: "17800", latitude: 42.181700, longitude: 2.490300 },
  { key: "avila", city: "Ávila", region: "Castilla y León", country: "España", address: "Plaza Mayor, 1", postal_code: "05001", latitude: 40.656600, longitude: -4.681800 },
  { key: "plasencia", city: "Plasencia", region: "Extremadura", country: "España", address: "Plaza Mayor, 3", postal_code: "10600", latitude: 40.031000, longitude: -6.089300 },
  { key: "laguardia", city: "Laguardia", region: "País Vasco", country: "España", address: "Plaza de la Paz, 4", postal_code: "01300", latitude: 42.541200, longitude: -2.565900 },
  { key: "hecho", city: "Hecho", region: "Aragón", country: "España", address: "Plaza de Hecho, s/n", postal_code: "22760", latitude: 42.765500, longitude: -0.749000 },
  { key: "orgiva", city: "Órgiva", region: "Andalucía", country: "España", address: "Plaza de la Iglesia, s/n", postal_code: "18400", latitude: 36.898500, longitude: -3.422400 },
  { key: "soller", city: "Sóller", region: "Islas Baleares", country: "España", address: "Puerto de Sóller, s/n", postal_code: "07100", latitude: 39.798700, longitude: 2.715000, status: "inactive" },
  { key: "segovia", city: "Segovia", region: "Castilla y León", country: "España", address: "Plaza Mayor, 1", postal_code: "40001", latitude: 40.948000, longitude: -4.118000 },
  { key: "cuenca", city: "Cuenca", region: "Castilla-La Mancha", country: "España", address: "Plaza Mayor, 2", postal_code: "16001", latitude: 40.070400, longitude: -2.137400 },
  { key: "teruel", city: "Teruel", region: "Aragón", country: "España", address: "Plaza del Torico, 1", postal_code: "44001", latitude: 40.345600, longitude: -1.106500 }
];

const ROUTES = [
  { title: "Puerto de Tarna y Ventana", description: "Cruce de la cordillera entre Asturias y León por carreteras de montaña con curvas rápidas, bosques y buenas vistas. Mejor fuera de los meses de nieve.", difficulty: "media", distance_km: 112.4, surface: "asfalto", start_point: "Plaza de la Catedral, Oviedo", estimated_minutes: 150, status: "publicada", is_active: true, host: "lucia", category: "Curvas", location: "oviedo" },
  { title: "Ronda - Grazalema por la Serranía", description: "Ruta entre pueblos blancos y sierras calizas, con tramos revirados y paisajes de dehesa. Ideal para una salida de día con parada a comer.", difficulty: "media", distance_km: 68.0, surface: "asfalto", start_point: "Puerta de Almocábar, Ronda", estimated_minutes: 120, status: "publicada", is_active: false, host: "javier", category: "Paisaje", location: "ronda" },
  { title: "Cabo de Gata y costa de Níjar", description: "Recorrido por el parque natural con paisaje desértico y calas al fondo. Asfalto en buen estado, curvas suaves y poco tráfico fuera de verano.", difficulty: "facil", distance_km: 85.2, surface: "mixto", start_point: "Aparcamiento de San José", estimated_minutes: 110, status: "publicada", is_active: true, host: "carmen", category: "Costa", location: "nijar" },
  { title: "Garrotxa volcánica: Olot - Santa Pau", description: "Carreteras estrechas entre volcanes extintos y hayedos, con pueblos de piedra y muchas curvas encadenadas. Conviene ir con calma por el firme irregular.", difficulty: "media", distance_km: 74.6, surface: "asfalto", start_point: "Plaza Clarà, Olot", estimated_minutes: 105, status: "publicada", is_active: true, host: "javier", category: "Paisaje", location: "olot" },
  { title: "Sierra de Gredos por el Puerto del Pico", description: "Subida por la antigua calzada hacia el valle del Tiétar, con rectas largas, curvas amplias y miradores sobre la sierra.", difficulty: "media", distance_km: 83.3, surface: "asfalto", start_point: "Plaza Mayor de Ávila", estimated_minutes: 135, status: "publicada", is_active: true, host: "lucia", category: "Curvas", location: "avila" },
  { title: "Valle del Jerte en flor", description: "Ruta tranquila entre cerezos y pueblos serranos. Especialmente bonita en primavera. Carretera ancha y buen asfalto, apta para principiantes.", difficulty: "facil", distance_km: 62.8, surface: "asfalto", start_point: "Plaza Mayor de Plasencia", estimated_minutes: 90, status: "publicada", is_active: true, host: "carmen", category: "Paisaje", location: "plasencia" },
  { title: "Ruta del vino por la Rioja Alavesa", description: "Circuito entre viñedos, bodegas y pueblos medievales con carreteras secundarias en muy buen estado. Perfecto para ir sin prisa y hacer varias paradas.", difficulty: "facil", distance_km: 58.9, surface: "asfalto", start_point: "Plaza de la Paz, Laguardia", estimated_minutes: 75, status: "publicada", is_active: true, host: "javier", category: "Paisaje", location: "laguardia" },
  { title: "Valles de Hecho y Ansó", description: "Recorrido por los valles del Pirineo aragonés con carreteras estrechas, tramos sin quitamiedos y mucha curva cerrada. Requiere experiencia y atención al tráfico de ganado.", difficulty: "dificil", distance_km: 105.5, surface: "mixto", start_point: "Plaza de Hecho", estimated_minutes: 180, status: "archivada", is_active: false, host: "lucia", category: "Off-road", location: "hecho" },
  { title: "La Alpujarra granadina", description: "Pueblos colgados de la ladera sur de Sierra Nevada, con curvas continuas y desniveles marcados. Buena opción para dos jornadas con noche en la zona.", difficulty: "media", distance_km: 96.7, surface: "asfalto", start_point: "Plaza de la Iglesia, Órgiva", estimated_minutes: 170, status: "borrador", is_active: true, host: "carmen", category: "Curvas", location: "orgiva" },
  { title: "Sa Calobra y la Serra de Tramuntana", description: "Clásico para motoristas: carretera de montaña con horquillas muy cerradas y paisaje espectacular. Mucha afluencia en temporada alta, mejor ir temprano.", difficulty: "dificil", distance_km: 62.4, surface: "asfalto", start_point: "Puerto de Sóller", estimated_minutes: 120, status: "publicada", is_active: true, host: "javier", category: "Curvas", location: "soller" },
  { title: "Segovia y el puerto de Navacerrada", description: "Ruta por la sierra de Guadarrama con curvas amplias, pinares y miradores. Salida desde el acueducto.", difficulty: "media", distance_km: 95.0, surface: "asfalto", start_point: "Acueducto de Segovia", estimated_minutes: 140, status: "publicada", is_active: true, host: "ana", category: "Paisaje", location: "segovia" },
  { title: "Hoces del Júcar en moto", description: "Carretera estrecha entre hoces y puentes de piedra. Muy bonita, con paradas cortas para fotos.", difficulty: "facil", distance_km: 54.3, surface: "asfalto", start_point: "Plaza Mayor de Cuenca", estimated_minutes: 90, status: "publicada", is_active: true, host: "pablo", category: "Histórica", location: "cuenca" },
  { title: "Maestrazgo: pueblos de piedra", description: "Pistas y tramos de tierra entre pueblos amurallados del Maestrazgo. Para motos con buena suspensión.", difficulty: "dificil", distance_km: 120.0, surface: "mixto", start_point: "Plaza del Torico", estimated_minutes: 200, status: "publicada", is_active: true, host: "javier", category: "Off-road", location: "teruel" },
  { title: "Ruta nocturna por Níjar", description: "Salida al atardecer por la costa de Almería. Carretera abierta y poco tráfico.", difficulty: "facil", distance_km: 40.0, surface: "asfalto", start_point: "Calle Real, Níjar", estimated_minutes: 75, status: "publicada", is_active: true, host: "pablo", category: "Nocturna", location: "nijar" },
  { title: "Valle de Ansó en familia", description: "Recorrido suave por el valle, apto para principiantes y con paradas en pueblos de montaña.", difficulty: "facil", distance_km: 45.0, surface: "asfalto", start_point: "Plaza de Hecho", estimated_minutes: 80, status: "publicada", is_active: true, host: "ana", category: "Familiar", location: "hecho" },
  { title: "Sierra de Gata: aventura de tierra", description: "Tramos de pista entre castaños y pueblos serranos. Requiere experiencia en tierra.", difficulty: "media", distance_km: 88.0, surface: "tierra", start_point: "Plaza Mayor de Plasencia", estimated_minutes: 160, status: "publicada", is_active: true, host: "lucia", category: "Aventura", location: "plasencia" },
  { title: "Murallas de Ávila en moto", description: "Ruta histórica alrededor de la ciudad amurallada, con vistas desde la carretera de la sierra.", difficulty: "facil", distance_km: 60.0, surface: "asfalto", start_point: "Plaza Mayor de Ávila", estimated_minutes: 95, status: "publicada", is_active: true, host: "ana", category: "Histórica", location: "avila" },
  { title: "Mallorca interior: Sóller y Deià", description: "Curvas continuas entre olivos y pueblos de la Tramuntana. Muy concurrida en verano.", difficulty: "media", distance_km: 70.0, surface: "asfalto", start_point: "Puerto de Sóller", estimated_minutes: 110, status: "publicada", is_active: true, host: "javier", category: "Costa", location: "olot" }
];

async function seed() {
  // Recrea el esquema vacío y después inserta los datos.
  await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  await pool.query(schemaSql);

  // ROLES
  const roleIds = {};
  for (const role of ROLES) {
    roleIds[role.slug] = await insert("roles", role);
  }

  // USUARIOS (hash de marcador: el login se hará con scrypt cuando se monte la autenticación)
  // Contraseña de ejemplo para los usuarios del seed: Motoroutes123
  const passwordHash = await hashPassword("Motoroutes123");
  const users = {
    admin: { role_id: roleIds.admin, first_name: "System", last_name: "Admin", email: "admin@motoroutes.local", password_hash: passwordHash, avatar_url: picsum("admin", 200, 200), is_active: true },
    lucia: { role_id: roleIds.host, first_name: "Lucía", last_name: "Ruta Norte", email: "lucia@motoroutes.local", password_hash: passwordHash, avatar_url: picsum("lucia-user", 200, 200), is_active: true },
    marcos: { role_id: roleIds.user, first_name: "Marcos", last_name: "Motero", email: "marcos@motoroutes.local", password_hash: passwordHash, avatar_url: null, is_active: true }
  };
  const userIds = {};
  for (const [key, user] of Object.entries(users)) {
    userIds[key] = await insert("users", user);
    await insert("profiles", { user_id: userIds[key], phone: "+34 600 000 000", bio: `Perfil de ${user.first_name} ${user.last_name}` });
  }

  // CATEGORÍAS (con imagen principal)
  const categoryIds = {};
  for (const category of CATEGORIES) {
    const slug = generateSlug(category.name);
    categoryIds[category.name] = await insert("categories", { ...category, slug });
    await insert("categories_images", { category_id: categoryIds[category.name], image_url: picsum(slug, 800, 400), alt_text: `Categoría ${category.name}`, is_primary: true, sort_order: 0 });
  }

  // GUÍAS (Lucía es la única ligada a un usuario con rol host)
  const hostIds = {};
  for (const host of HOSTS) {
    const { key, ...data } = host;
    const slug = generateSlug(data.name);
    hostIds[key] = await insert("hosts", { ...data, slug, user_id: key === "lucia" ? userIds.lucia : null });
    await insert("hosts_images", { host_id: hostIds[key], image_url: picsum(slug, 400, 400), alt_text: `Foto de ${data.name}`, is_primary: true, sort_order: 0 });
  }
  // Una segunda imagen de Lucía, no principal, para comprobar el orden
  await insert("hosts_images", { host_id: hostIds.lucia, image_url: picsum("lucia-2", 400, 400), alt_text: "Lucía en ruta", is_primary: false, sort_order: 1 });

  // LOCALIZACIONES (con imagen principal)
  const locationIds = {};
  for (const location of LOCATIONS) {
    const { key, ...data } = location;
    const slug = generateSlug(`${data.city} ${data.country}`);
    locationIds[key] = await insert("locations", { ...data, slug, status: data.status ?? "active", is_active: data.status !== "inactive" });
    await insert("locations_images", { location_id: locationIds[key], image_url: picsum(slug, 800, 600), alt_text: `Vista de ${data.city}`, is_primary: true, sort_order: 0 });
  }

  // RUTAS con sus imágenes
  const routeIds = {};
  for (const [index, route] of ROUTES.entries()) {
    const { host, category, location, ...data } = route;
    const slug = generateSlug(data.title);
    const routeId = await insert("rutas", {
      ...data,
      slug,
      host_id: hostIds[host],
      category_id: categoryIds[category],
      location_id: locationIds[location]
    });
    routeIds[slug] = routeId;

    // Las tres primeras rutas tienen varias imágenes; el resto, una principal.
    const imageCount = 3;
    for (let position = 0; position < imageCount; position += 1) {
      await insert("rutas_images", {
        ruta_id: routeId,
        image_url: picsum(`${slug}-${position + 1}`, 800, 600),
        alt_text: `${data.title} (${position + 1})`,
        is_primary: position === 0,
        sort_order: position
      });
    }
  }

  // SALIDAS: cubren todos los estados y casos (programada, completa, cancelada, finalizada, inactiva)
  // Salidas: varias futuras por ruta (disponibilidad y precios), una llena, una cancelada, una pasada y una inactiva.
  const departures = [];
  ROUTES.forEach((_, index) => {
    departures.push({ route: index, date: `2027-03-${String(8 + (index % 18)).padStart(2, "0")}`, start: "09:00", end: "18:00", capacity: 12, booked: index % 5, price: 30 + (index % 6) * 8, status: "scheduled", is_active: true });
    departures.push({ route: index, date: `2027-04-${String(4 + (index % 20)).padStart(2, "0")}`, start: "08:30", end: "17:30", capacity: 8, booked: 8, price: 40 + index, status: "full", is_active: true });
  });
  departures.push({ route: 1, date: "2027-02-14", start: "10:00", end: "16:00", capacity: 8, booked: 0, price: 35.5, status: "cancelled", is_active: true });
  departures.push({ route: 2, date: "2026-06-20", start: "10:00", end: "19:00", capacity: 15, booked: 15, price: 60.0, status: "completed", is_active: true });
  departures.push({ route: 3, date: "2027-05-01", start: "09:30", end: "16:00", capacity: 12, booked: 5, price: 40.0, status: "scheduled", is_active: false });
  for (const departure of departures) {
    const route = ROUTES[departure.route];
    const slug = generateSlug(route.title);
    const departureId = randomUUID();
    await insert("departures", {
      id: departureId,
      sku: buildSku(routeIds[slug], `${departure.date}T${departure.start}:00+01:00`, departureId),
      ruta_id: routeIds[slug],
      slug: `${slug}-${departure.date}`,
      start_datetime: `${departure.date}T${departure.start}:00+01:00`,
      end_datetime: `${departure.date}T${departure.end}:00+01:00`,
      capacity: departure.capacity,
      booked_participants: departure.booked,
      price: departure.price,
      status: departure.status,
      is_active: departure.is_active
    });
  }

  // COMENTARIOS: Marcos y Lucía opinan sobre las primeras rutas (uno por usuario y ruta).
  const COMMENTS = [
    { route: 0, user: "marcos", rating: 5, content: "Curvas espectaculares y el guía muy atento. Repetiría sin dudarlo." },
    { route: 0, user: "lucia", rating: 4, content: "Muy bonita, aunque hay tramos con gravilla después de llover." },
    { route: 1, user: "marcos", rating: 3, content: "El paisaje vale la pena, pero se hizo algo larga para el ritmo del grupo." },
    { route: 2, user: "marcos", rating: 4, content: "Buena organización y paradas bien elegidas. El asfalto en buen estado." }
  ];
  for (const comment of COMMENTS) {
    const slug = generateSlug(ROUTES[comment.route].title);
    await insert("comments", {
      ruta_id: routeIds[slug],
      user_id: userIds[comment.user],
      rating: comment.rating,
      content: comment.content
    });
  }

  // WISHLIST: Marcos tiene guardadas las dos primeras rutas.
  const WISHLIST = [{ route: 0, user: "marcos" }, { route: 1, user: "marcos" }];
  for (const item of WISHLIST) {
    const slug = generateSlug(ROUTES[item.route].title);
    await insert("wishlists", { user_id: userIds[item.user], ruta_id: routeIds[slug] });
  }

  console.log(
    `Datos cargados: ${ROLES.length} roles, ${Object.keys(users).length} usuarios, ${CATEGORIES.length} categorías, ` +
      `${HOSTS.length} guías, ${LOCATIONS.length} localizaciones, ${ROUTES.length} rutas, ${departures.length} salidas , ${COMMENTS.length} comentarios y ${WISHLIST.length} favoritos.`
  );
}

seed()
  .catch((error) => {
    console.error("Error al ejecutar el seed:", error.message);
    process.exitCode = 1;
  })
  .finally(() => closeDB());
