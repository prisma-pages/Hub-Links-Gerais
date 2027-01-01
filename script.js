/**
 * Hub Central — Links Gerais (Design System Verde Floresta & Areia v1.0)
 * Lógica de Relógio, Clima (Open-Meteo), Seed Diário de Frases,
 * Sidebar recolhível e Sincronização via Google Apps Script
 */

// 1. Constante da URL da API do Google Apps Script (limpa, sem espaços)
const API_URL =
  'https://script.google.com/macros/s/AKfycbxiyBqb1S-8oZJUEjf9DAStsftWgCB-TpqNL8NGYYKPMZWYwyyG9VgdOX2U2mMAoFZPLg/exec'.trim();

// Coordenadas fixas do Clima Local
const DEFAULT_COORDS = {
  latitude: -20.26727,
  longitude: -40.24704,
  label: 'Clima Local'
};

// Chaves de armazenamento local
const STORAGE_KEY = 'hub_links_sync_v3';
const WEATHER_STORAGE_KEY = 'hub_links_weather_v1';
const SIDEBAR_STORAGE_KEY = 'hub_links_sidebar_collapsed_v1';

let weatherIntervalId = null;

try {
  localStorage.removeItem('hub_links_gerais_swr_cache');
  localStorage.removeItem('hub_links_gerais_swr_cache_v2');
  localStorage.removeItem('hub_central_dados_cache_v1');
  localStorage.removeItem('hub_links_theme_v1');
} catch { }

let dados = { links: [], frases: [] };

try {
  const cacheSalvo = localStorage.getItem(STORAGE_KEY);
  if (cacheSalvo) {
    const parsed = JSON.parse(cacheSalvo);
    if (parsed && Array.isArray(parsed.links) && Array.isArray(parsed.frases)) {
      dados = parsed;
    }
  }
} catch { }

let abaAtiva = 'inicio';
let sementeDataAtual = '';

// Normalização de texto (remove acentos, espaços extras e converte para minúsculas)
const normalizar = (str) =>
  str
    ? str
      .toString()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toLowerCase()
    : '';

/* ==========================================================================
   SIDEBAR RECOLHÍVEL
   ========================================================================== */
function initSidebar() {
  const appShell = document.getElementById('app-shell');
  const btnSidebar = document.getElementById('btn-toggle-sidebar');

  try {
    if (localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true' && appShell) {
      appShell.classList.add('sidebar-collapsed');
    }
  } catch { }

  if (btnSidebar && appShell) {
    btnSidebar.addEventListener('click', () => {
      const recolhido = appShell.classList.toggle('sidebar-collapsed');
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, String(recolhido));
      } catch { }
    });
  }
}

/* ==========================================================================
   TOASTS (FEEDBACK RÁPIDO)
   ========================================================================== */
function mostrarToast(mensagem, tipo = 'success') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast toast-${tipo}`;
  toast.textContent = mensagem;

  container.appendChild(toast);

  setTimeout(() => {
    toast.remove();
  }, 2400);
}

/* ==========================================================================
   RELÓGIO DIGITAL, SAUDAÇÃO E DATA POR EXTENSO (TEMPO REAL)
   ========================================================================== */
function getLocalYYYYMMDD(dateObj = new Date()) {
  const year = dateObj.getFullYear();
  const month = String(dateObj.getMonth() + 1).padStart(2, '0');
  const day = String(dateObj.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatFullPortugueseDate(dateObj) {
  const diasSemana = [
    'Domingo',
    'Segunda-feira',
    'Terça-feira',
    'Quarta-feira',
    'Quinta-feira',
    'Sexta-feira',
    'Sábado'
  ];
  const meses = [
    'Janeiro',
    'Fevereiro',
    'Março',
    'Abril',
    'Maio',
    'Junho',
    'Julho',
    'Agosto',
    'Setembro',
    'Outubro',
    'Novembro',
    'Dezembro'
  ];

  const diaSemana = diasSemana[dateObj.getDay()];
  const diaMes = dateObj.getDate();
  const mes = meses[dateObj.getMonth()];
  const ano = dateObj.getFullYear();

  return `${diaSemana}, ${diaMes} de ${mes} de ${ano}`;
}

function obterSaudacaoHorario(dateObj = new Date()) {
  const hora = dateObj.getHours();
  if (hora >= 5 && hora < 12) return 'Bom dia';
  if (hora >= 12 && hora < 18) return 'Boa tarde';
  return 'Boa noite';
}

function updateClock() {
  const now = new Date();
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  const seconds = String(now.getSeconds()).padStart(2, '0');

  const clockEl = document.getElementById('clock-time');
  const dateEl = document.getElementById('clock-date');
  const greetingEl = document.getElementById('welcome-greeting');

  if (clockEl) clockEl.textContent = `${hours}:${minutes}:${seconds}`;
  if (dateEl) dateEl.textContent = formatFullPortugueseDate(now);
  if (greetingEl) {
    greetingEl.textContent = `${obterSaudacaoHorario(now)}, seja bem-vindo!`;
  }

  const todaySeed = getLocalYYYYMMDD(now);
  if (sementeDataAtual && sementeDataAtual !== todaySeed) {
    sementeDataAtual = todaySeed;
    renderDailyQuote();
  }
}

/* ==========================================================================
   CLIMA EM TEMPO REAL (OPEN-METEO API)
   ========================================================================== */
function getWeatherInfoFromWMO(code) {
  const sunSvg = `
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="12" cy="12" r="4"></circle>
      <path d="M12 2v2"></path><path d="M12 20v2"></path>
      <path d="m4.93 4.93 1.41 1.41"></path><path d="m17.66 17.66 1.41 1.41"></path>
      <path d="M2 12h2"></path><path d="M20 12h2"></path>
      <path d="m6.34 17.66-1.41 1.41"></path><path d="m19.07 4.93-1.41 1.41"></path>
    </svg>`;

  const cloudSunSvg = `
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M12 2v2"></path><path d="m4.93 4.93 1.41 1.41"></path>
      <path d="M20 12h2"></path><path d="m19.07 4.93-1.41 1.41"></path>
      <path d="M15.947 12.65a4 4 0 0 0-5.925-4.128"></path>
      <path d="M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6Z"></path>
    </svg>`;

  const cloudSvg = `
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"></path>
    </svg>`;

  const rainSvg = `
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"></path>
      <path d="M16 14v6"></path><path d="M8 14v6"></path><path d="M12 16v6"></path>
    </svg>`;

  const stormSvg = `
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M6 16.326A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 .5 8.973"></path>
      <path d="m13 12-3 5h4l-3 5"></path>
    </svg>`;

  if (code === 0) return { text: 'Céu limpo', svg: sunSvg };
  if (code === 1) return { text: 'Predominantemente limpo', svg: cloudSunSvg };
  if (code === 2) return { text: 'Parcialmente nublado', svg: cloudSunSvg };
  if (code === 3) return { text: 'Encoberto', svg: cloudSvg };
  if (code === 45 || code === 48) return { text: 'Neblina / Nevoeiro', svg: cloudSvg };
  if (code >= 51 && code <= 57) return { text: 'Garoa leve', svg: rainSvg };
  if (code >= 61 && code <= 67) return { text: 'Chuva moderada', svg: rainSvg };
  if (code >= 80 && code <= 82) return { text: 'Pancadas de chuva', svg: rainSvg };
  if (code >= 95) return { text: 'Tempestade com trovoadas', svg: stormSvg };

  return { text: 'Condição estável', svg: cloudSunSvg };
}

function formatarHoraCurta(timestamp) {
  const dt = timestamp ? new Date(timestamp) : new Date();
  const hh = String(dt.getHours()).padStart(2, '0');
  const mm = String(dt.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function lerCacheClima() {
  try {
    const raw = localStorage.getItem(WEATHER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.temp === 'number') return parsed;
  } catch {}
  return null;
}

function salvarCacheClima(weatherData) {
  try {
    localStorage.setItem(WEATHER_STORAGE_KEY, JSON.stringify(weatherData));
  } catch {}
}

function renderWeatherCard(weatherData, isFromCache = false) {
  if (!weatherData) return;

  const tempEl = document.getElementById('weather-temp');
  const descEl = document.getElementById('weather-condition');
  const feelsEl = document.getElementById('weather-feels');
  const minMaxEl = document.getElementById('weather-minmax');
  const humidityEl = document.getElementById('weather-humidity');
  const rainEl = document.getElementById('weather-rain');
  const windEl = document.getElementById('weather-wind');
  const iconBoxEl = document.getElementById('weather-icon-box');
  const locEl = document.getElementById('weather-location');
  const updatedEl = document.getElementById('weather-updated');

  const info = getWeatherInfoFromWMO(weatherData.weatherCode);

  if (tempEl) tempEl.textContent = `${Math.round(weatherData.temp)}°C`;
  if (descEl) descEl.textContent = info.text;
  if (feelsEl) feelsEl.textContent = `Sensação: ${Math.round(weatherData.feelsLike)}°C`;
  if (minMaxEl) {
    const minStr = Number.isFinite(weatherData.tempMin) ? `${Math.round(weatherData.tempMin)}°` : '--°';
    const maxStr = Number.isFinite(weatherData.tempMax) ? `${Math.round(weatherData.tempMax)}°` : '--°';
    minMaxEl.textContent = `${minStr} / ${maxStr}`;
  }
  if (humidityEl) humidityEl.textContent = `${Math.round(weatherData.humidity)}%`;
  if (rainEl) {
    const rainStr = Number.isFinite(weatherData.rainProb) ? `${Math.round(weatherData.rainProb)}%` : '--%';
    rainEl.textContent = rainStr;
  }
  if (windEl) windEl.textContent = `${Math.round(weatherData.windSpeed)} km/h`;
  if (iconBoxEl) iconBoxEl.innerHTML = info.svg;
  if (locEl && weatherData.label) locEl.textContent = weatherData.label;

  if (updatedEl) {
    const hora = formatarHoraCurta(weatherData.updatedAt);
    updatedEl.textContent = isFromCache ? `Último cache: ${hora}` : `Atualizado às ${hora}`;
  }
}

async function fetchWeatherByCoords(lat, lon, label = 'Clima Local') {
  const descEl = document.getElementById('weather-condition');
  const updatedEl = document.getElementById('weather-updated');

  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=1&timezone=auto`;
    const response = await fetch(url);
    if (!response.ok) throw new Error('Falha ao buscar clima');

    const data = await response.json();
    const current = data.current;
    const daily = data.daily;

    if (current) {
      const weatherData = {
        temp: current.temperature_2m,
        feelsLike: current.apparent_temperature,
        humidity: current.relative_humidity_2m,
        windSpeed: current.wind_speed_10m,
        weatherCode: current.weather_code,
        tempMin: daily && Array.isArray(daily.temperature_2m_min) ? daily.temperature_2m_min[0] : NaN,
        tempMax: daily && Array.isArray(daily.temperature_2m_max) ? daily.temperature_2m_max[0] : NaN,
        rainProb: daily && Array.isArray(daily.precipitation_probability_max) ? daily.precipitation_probability_max[0] : NaN,
        label,
        updatedAt: Date.now()
      };

      salvarCacheClima(weatherData);
      renderWeatherCard(weatherData, false);
    }
  } catch (error) {
    console.warn('Erro ao consultar Open-Meteo:', error);
    const cacheSalvo = lerCacheClima();
    if (cacheSalvo) {
      renderWeatherCard(cacheSalvo, true);
    } else {
      if (descEl) descEl.textContent = 'Clima indisponível no momento';
      if (updatedEl) updatedEl.textContent = 'Sem conexão';
    }
  }
}

function initWeather() {
  const cacheInicial = lerCacheClima();
  if (cacheInicial) {
    renderWeatherCard(cacheInicial, true);
  }

  fetchWeatherByCoords(
    DEFAULT_COORDS.latitude,
    DEFAULT_COORDS.longitude,
    DEFAULT_COORDS.label
  );

  if (weatherIntervalId === null) {
    weatherIntervalId = setInterval(() => {
      fetchWeatherByCoords(
        DEFAULT_COORDS.latitude,
        DEFAULT_COORDS.longitude,
        DEFAULT_COORDS.label
      );
    }, 900000);
  }
}

/* ==========================================================================
   FRASE DO DIA & NORMALIZAÇÃO DE DADOS
   ========================================================================== */
function hashDateSeed(dateStr) {
  let hash = 2166136261;
  for (let i = 0; i < dateStr.length; i++) {
    hash ^= dateStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b);
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0xc2b2ae35);
  hash ^= hash >>> 16;

  return Math.abs(hash >>> 0);
}

function extrairTextoFrase(item) {
  if (typeof item === 'string') return item.trim();
  if (item && typeof item === 'object') {
    const valor =
      item.Frase ??
      item.frase ??
      item.Texto ??
      item.texto ??
      Object.values(item).find((v) => typeof v === 'string' && v.trim().length > 0) ??
      '';
    return String(valor).trim();
  }
  return '';
}

function normalizarItemLink(item) {
  if (!item || typeof item !== 'object') return null;

  const chaves = Object.keys(item);
  const obterValor = (possiveisNomes) => {
    for (const nomePossivel of possiveisNomes) {
      if (item[nomePossivel] !== undefined && item[nomePossivel] !== null) {
        return String(item[nomePossivel]).trim();
      }
      const chaveEncontrada = chaves.find(
        (k) => normalizar(k) === normalizar(nomePossivel)
      );
      if (chaveEncontrada && item[chaveEncontrada] !== undefined && item[chaveEncontrada] !== null) {
        return String(item[chaveEncontrada]).trim();
      }
    }
    return '';
  };

  const Nome = obterValor(['Nome', 'nome', 'titulo', 'Título', 'site', 'Site']);
  const URL = obterValor(['URL', 'url', 'link', 'Link', 'endereco', 'Endereço']);
  const Categoria = obterValor(['Categoria', 'categoria', 'aba', 'Aba', 'secao', 'Seção']);

  if (!Nome && !URL) return null;
  return { Nome: Nome || 'Link', URL: URL || '#', Categoria };
}

function renderDailyQuote() {
  const quoteEl = document.getElementById('daily-quote');
  if (!quoteEl) return;

  const listaFrases = Array.isArray(dados.frases) ? dados.frases : [];
  const validQuotes = listaFrases
    .map(extrairTextoFrase)
    .filter((q) => q.length > 0);

  if (validQuotes.length === 0) {
    quoteEl.textContent = 'Sincronizando frase do dia...';
    return;
  }

  const todaySeed = getLocalYYYYMMDD(new Date());
  sementeDataAtual = todaySeed;

  const sementeCombinada = `${todaySeed}-${validQuotes.join('|')}`;
  const seedHash = hashDateSeed(sementeCombinada);
  const selectedIndex = seedHash % validQuotes.length;
  const chosenQuote = validQuotes[selectedIndex];

  quoteEl.textContent =
    chosenQuote.startsWith('"') || chosenQuote.startsWith('“')
      ? chosenQuote
      : `“${chosenQuote}”`;
}

/* ==========================================================================
   CONEXÃO COM A PLANILHA (GOOGLE APPS SCRIPT)
   ========================================================================== */
async function carregarDadosPlanilha() {
  try {
    const urlSemCache = `${API_URL}${API_URL.includes('?') ? '&' : '?'}t=${Date.now()}`;
    const response = await fetch(urlSemCache, {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
      redirect: 'follow'
    });

    if (!response.ok) {
      throw new Error(`Erro HTTP: ${response.status}`);
    }

    const jsonRecebido = await response.json();
    console.log('[Sucesso Planilha]', jsonRecebido);

    if (jsonRecebido && typeof jsonRecebido === 'object') {
      const arrayLinksBruto =
        jsonRecebido.links ||
        jsonRecebido.Links ||
        jsonRecebido.LINKS ||
        (Array.isArray(jsonRecebido) ? jsonRecebido : null);

      const arrayFrasesBruto =
        jsonRecebido.frases ||
        jsonRecebido.Frases ||
        jsonRecebido.FRASES ||
        null;

      if (Array.isArray(arrayLinksBruto)) {
        dados.links = arrayLinksBruto
          .map(normalizarItemLink)
          .filter((item) => item !== null);
      }

      if (Array.isArray(arrayFrasesBruto)) {
        dados.frases = arrayFrasesBruto
          .map(extrairTextoFrase)
          .filter((texto) => texto.length > 0);
      }

      console.log('[Hub Sync] Dados sincronizados da planilha:', dados);

      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(dados));
      } catch (e) {
        console.warn('Não foi possível salvar no localStorage:', e);
      }
    }
  } catch (error) {
    console.error('Erro ao buscar dados da planilha:', error);
  } finally {
    renderDailyQuote();
    if (abaAtiva !== 'inicio') {
      renderCategoryLinks(abaAtiva);
    }
  }
}

/* ==========================================================================
   NAVEGAÇÃO NAS ABAS E CARDS DE LINKS
   ========================================================================== */
function getFaviconUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(parsed.hostname)}&sz=64`;
  } catch {
    return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(rawUrl)}&sz=64`;
  }
}

function createCopyButton(url, nome) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn-action btn-action-primary';
  btn.title = 'Copiar URL para a área de transferência';
  btn.textContent = 'Copiar Link';

  btn.addEventListener('click', async (event) => {
    event.stopPropagation();

    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const tempInput = document.createElement('textarea');
      tempInput.value = url;
      document.body.appendChild(tempInput);
      tempInput.select();
      document.execCommand('copy');
      document.body.removeChild(tempInput);
    }

    btn.classList.remove('btn-action-primary');
    btn.classList.add('btn-action-success');
    btn.textContent = 'Copiado!';
    mostrarToast(`Link "${nome}" copiado para a área de transferência.`, 'success');

    setTimeout(() => {
      btn.classList.remove('btn-action-success');
      btn.classList.add('btn-action-primary');
      btn.textContent = 'Copiar Link';
    }, 1800);
  });

  return btn;
}

function renderCategoryLinks(categoriaSelecionada) {
  const gridEl = document.getElementById('links-grid');
  const titleEl = document.getElementById('current-category-title');
  const countEl = document.getElementById('current-category-count');

  if (!gridEl) return;

  if (titleEl) titleEl.textContent = categoriaSelecionada;
  gridEl.innerHTML = '';

  const linksPadronizados = (dados.links || [])
    .map(normalizarItemLink)
    .filter((item) => item !== null);

  const linksFiltrados = linksPadronizados.filter(
    (item) => normalizar(item.Categoria) === normalizar(categoriaSelecionada)
  );

  if (countEl) {
    const total = linksFiltrados.length;
    countEl.textContent = `${total} ${total === 1 ? 'link' : 'links'}`;
  }

  if (linksFiltrados.length === 0) {
    gridEl.innerHTML = `
      <div class="empty-state">
        Nenhum link encontrado para <strong>${categoriaSelecionada}</strong>.
      </div>
    `;
    return;
  }

  linksFiltrados.forEach((item) => {
    const nome = (item.Nome || 'Link').toString().trim();
    const rawUrl = (item.URL || '#').toString().trim();
    const url = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;

    const card = document.createElement('article');
    card.className = 'link-card';
    card.setAttribute('role', 'link');
    card.setAttribute('tabindex', '0');
    card.setAttribute('aria-label', `Abrir ${nome} em nova aba`);

    const cardTop = document.createElement('div');
    cardTop.className = 'link-card-top';

    const iconBox = document.createElement('div');
    iconBox.className = 'link-icon-box';

    const favicon = document.createElement('img');
    favicon.className = 'favicon-img';
    favicon.src = getFaviconUrl(url);
    favicon.alt = '';
    favicon.loading = 'lazy';

    favicon.addEventListener('error', () => {
      iconBox.innerHTML = `
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path>
          <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path>
        </svg>
      `;
    });

    iconBox.appendChild(favicon);
    const copyBtn = createCopyButton(url, nome);

    cardTop.appendChild(iconBox);
    cardTop.appendChild(copyBtn);

    const linkTitle = document.createElement('h2');
    linkTitle.className = 'link-name';
    linkTitle.textContent = nome;

    card.appendChild(cardTop);
    card.appendChild(linkTitle);

    card.addEventListener('click', () => {
      window.open(url, '_blank', 'noopener,noreferrer');
    });

    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        window.open(url, '_blank', 'noopener,noreferrer');
      }
    });

    gridEl.appendChild(card);
  });
}

function setupNavigation() {
  const navButtons = document.querySelectorAll('[data-tab]');
  const homeSection = document.getElementById('home-section');
  const linksSection = document.getElementById('links-section');

  navButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const categoriaSelecionada = btn.getAttribute('data-tab');
      if (!categoriaSelecionada) return;

      abaAtiva = categoriaSelecionada;

      navButtons.forEach((b) => {
        if (b.getAttribute('data-tab') === categoriaSelecionada) {
          b.classList.add('active');
        } else {
          b.classList.remove('active');
        }
      });

      if (categoriaSelecionada === 'inicio') {
        linksSection.classList.remove('active');
        homeSection.classList.add('active');
        carregarDadosPlanilha();
      } else {
        homeSection.classList.remove('active');
        linksSection.classList.add('active');
        renderCategoryLinks(categoriaSelecionada);
        carregarDadosPlanilha();
      }
    });
  });
}

/* ==========================================================================
   INICIALIZAÇÃO
   ========================================================================== */
document.addEventListener('DOMContentLoaded', () => {
  initSidebar();
  carregarDadosPlanilha();

  updateClock();
  setInterval(updateClock, 1000);

  initWeather();
  setupNavigation();
  renderDailyQuote();

  setInterval(carregarDadosPlanilha, 60000);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      carregarDadosPlanilha();
    }
  });
});
