const { URL } = require("node:url");
const { ApiError } = require("../utils/api-error");
const animeav1Service = require("./animeav1.service");
const jkanimeService = require("./jkanime.service");
const animeflvService = require("./animeflv.service");
const tioanimeService = require("./tioanime.service");
const monoschinosService = require("./monoschinos.service");

const DEFAULT_ANIME_DOMAIN = process.env.DEFAULT_ANIME_DOMAIN || "animeav1.com";

const DEFAULT_PROVIDER_DOMAINS = {
  animeav1: [DEFAULT_ANIME_DOMAIN, "animeav1.com", "www.animeav1.com"],
  jkanime: ["jkanime.net", "www.jkanime.net"],
  animeflv: ["www3.animeflv.net", "www4.animeflv.net", "animeflv.net", "www.animeflv.net"],
  tioanime: ["tioanime.com", "www.tioanime.com"],
  monoschinos: ["monoschinos.st", "www.monoschinos.st", "monoschinos2.com", "www.monoschinos2.com"],
};

const PROVIDERS = [
  {
    id: "animeav1",
    label: "AnimeAV1",
    domains: [...DEFAULT_PROVIDER_DOMAINS.animeav1],
    service: animeav1Service,
  },
  {
    id: "jkanime",
    label: "JKAnime",
    domains: [...DEFAULT_PROVIDER_DOMAINS.jkanime],
    service: jkanimeService,
  },
  {
    id: "animeflv",
    label: "AnimeFLV",
    domains: [...DEFAULT_PROVIDER_DOMAINS.animeflv],
    service: animeflvService,
  },
  {
    id: "tioanime",
    label: "TioAnime",
    domains: [...DEFAULT_PROVIDER_DOMAINS.tioanime],
    service: tioanimeService,
  },
  {
    id: "monoschinos",
    label: "MonosChinos",
    domains: [...DEFAULT_PROVIDER_DOMAINS.monoschinos],
    service: monoschinosService,
  },
];

function normalizeDomain(value) {
  if (!value || typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim().toLowerCase();
  if (!trimmed) {
    return null;
  }

  try {
    if (trimmed.includes("://")) {
      return new URL(trimmed).hostname.toLowerCase();
    }
    return new URL(`https://${trimmed}`).hostname.toLowerCase();
  } catch (_error) {
    return trimmed.split("/")[0];
  }
}

function domainMatches(domain, candidate) {
  if (!domain || !candidate) {
    return false;
  }

  if (domain === candidate) {
    return true;
  }

  return domain.endsWith(`.${candidate}`);
}

function findProviderByDomain(domainCandidate) {
  const domain = normalizeDomain(domainCandidate);
  if (!domain) {
    return null;
  }

  return (
    PROVIDERS.find((provider) => provider.domains.some((candidate) => domainMatches(domain, candidate))) || null
  );
}

function findProviderById(providerId) {
  if (!providerId || typeof providerId !== "string") {
    return null;
  }

  const normalized = providerId.trim().toLowerCase();
  return PROVIDERS.find((provider) => provider.id === normalized) || null;
}

function findProviderForUrl(urlCandidate) {
  if (!urlCandidate || typeof urlCandidate !== "string") {
    return null;
  }

  try {
    const host = new URL(urlCandidate).hostname;
    return findProviderByDomain(host);
  } catch (_error) {
    return null;
  }
}

const providerFailureCooldown = new Map();
const COOLDOWN_MS = 3 * 60 * 1000;

function isProviderCoolingDown(providerId) {
  const until = providerFailureCooldown.get(providerId);
  if (!until) return false;
  if (Date.now() > until) {
    providerFailureCooldown.delete(providerId);
    return false;
  }
  return true;
}

function attachProviderSource(result, provider) {
  const results = Array.isArray(result?.data?.results)
    ? result.data.results.map((item) => ({
        ...item,
        source: item.source || provider.label,
      }))
    : [];
  return {
    ...result,
    data: {
      ...(result?.data || {}),
      results,
      count: results.length,
    },
    source: provider.label,
    providerId: provider.id,
  };
}

async function searchAnime(query, domainCandidate) {
  const isAuto = !domainCandidate || String(domainCandidate).trim().toLowerCase() === "auto";
  const forcedProvider = isAuto ? null : (findProviderByDomain(domainCandidate) || findProviderById(domainCandidate));
  const providersToTry = forcedProvider
    ? [forcedProvider, ...PROVIDERS.filter((p) => p.id !== forcedProvider.id)]
    : PROVIDERS;

  let lastEmpty = null;
  let forcedFailed = false;
  const errors = [];

  for (const provider of providersToTry) {
    const isForced = forcedProvider && provider.id === forcedProvider.id;

    if (isProviderCoolingDown(provider.id)) {
      if (isForced) forcedFailed = true;
      continue;
    }

    try {
      const result = await provider.service.searchAnime(query, provider.domains[0]);
      const normalized = attachProviderSource(result, provider);
      const count = normalized.data.count;

      if (count > 0) {
        return {
          ...normalized,
          ...(forcedFailed && forcedProvider ? { fallbackFrom: forcedProvider.label } : {}),
        };
      }

      if (!lastEmpty) {
        lastEmpty = {
          ...normalized,
          ...(forcedFailed && forcedProvider ? { fallbackFrom: forcedProvider.label } : {}),
        };
      }

      // If forced provider returned 0 results legitimately, try other providers only if query is long/specific
      if (isForced && !forcedFailed) {
        continue;
      }
    } catch (error) {
      providerFailureCooldown.set(provider.id, Date.now() + COOLDOWN_MS);
      if (isForced) {
        forcedFailed = true;
      }
      errors.push({ provider: provider.id, error });
    }
  }

  if (lastEmpty) {
    return lastEmpty;
  }

  if (errors.length > 0 && errors[0]?.error) {
    throw errors[0].error;
  }

  throw new ApiError(502, "No se pudo completar la busqueda en proveedores");
}

async function getAnimeInfo(urlCandidate) {
  const provider = findProviderForUrl(urlCandidate) || PROVIDERS[0];
  if (!provider) {
    throw new ApiError(400, "Proveedor no soportado");
  }

  const result = await provider.service.getAnimeInfo(urlCandidate);
  return {
    ...result,
    source: provider.label,
    providerId: provider.id,
  };
}

async function getEpisodeLinks(urlCandidate, includeMega, excludeServers) {
  const provider = findProviderForUrl(urlCandidate) || PROVIDERS[0];
  if (!provider) {
    throw new ApiError(400, "Proveedor no soportado");
  }

  const result = await provider.service.getEpisodeLinks(urlCandidate, includeMega, excludeServers);
  return {
    ...result,
    source: provider.label,
    providerId: provider.id,
  };
}

function getProviderDomains() {
  const out = {};
  for (const p of PROVIDERS) {
    out[p.id] = p.domains[0];
  }
  return out;
}

function getDefaultProviderDomains() {
  const out = {};
  for (const [id, list] of Object.entries(DEFAULT_PROVIDER_DOMAINS)) {
    out[id] = list[0];
  }
  return out;
}

function setProviderDomains(overrides = {}) {
  if (!overrides || typeof overrides !== "object") return getProviderDomains();
  for (const p of PROVIDERS) {
    const defaults = DEFAULT_PROVIDER_DOMAINS[p.id] || [];
    const custom = normalizeDomain(overrides[p.id]);
    const merged = custom ? [custom, ...defaults.filter((d) => d !== custom)] : [...defaults];
    p.domains = Array.from(new Set(merged));
    providerFailureCooldown.delete(p.id);
  }
  return getProviderDomains();
}

function resetProviderDomains() {
  return setProviderDomains({});
}

module.exports = {
  searchAnime,
  getAnimeInfo,
  getEpisodeLinks,
  getProviderDomains,
  getDefaultProviderDomains,
  setProviderDomains,
  resetProviderDomains,
};
