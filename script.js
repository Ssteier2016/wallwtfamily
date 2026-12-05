// ============================================
// IMPORTS DE FIREBASE (MÓDULO ES6)
// ============================================
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, setPersistence, browserLocalPersistence, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import { getFirestore, doc, setDoc, getDoc, onSnapshot } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';

// ============================================
// CONFIGURACIÓN DE FIREBASE (TUS DATOS)
// ============================================
const firebaseConfig = {
    apiKey: "AIzaSyBxMzw8I7nc7e29X1xQoH2kgGHIiHzLUGo",
    authDomain: "presupuesto-familiar-15478.firebaseapp.com",
    databaseURL: "https://presupuesto-familiar-15478-default-rtdb.firebaseio.com",
    projectId: "presupuesto-familiar-15478",
    storageBucket: "presupuesto-familiar-15478.firebasestorage.app",
    messagingSenderId: "436445257047",
    appId: "1:436445257047:web:e692e018781bbdeb7c3212",
    measurementId: "G-CBPM2XMB67"
};

let app, auth, db, googleProvider;
let firebaseEnabled = false;

try {
    app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    googleProvider = new GoogleAuthProvider();
    db = getFirestore(app);
    firebaseEnabled = true;
    setPersistence(auth, browserLocalPersistence);

    onAuthStateChanged(auth, async (user) => {
        if (user) {
            currentUser = user;
            
            const userNameSpan = document.getElementById('userName');
            const loginBtn = document.getElementById('loginGoogleBtn');
            const logoutBtn = document.getElementById('logoutBtn');
            if (userNameSpan) userNameSpan.innerText = user.displayName || user.email;
            if (loginBtn) loginBtn.style.display = 'none';
            if (logoutBtn) logoutBtn.style.display = 'flex';
            
            // Ocultar barrera de login
            const barrier = document.getElementById('loginBarrier');
            if (barrier) barrier.style.display = 'none';
            
            // Verificar si en su propio perfil de la nube hay guardado una vinculación de billetera compartida
            try {
                const myDocRef = doc(db, 'users', user.uid);
                const myDocSnap = await getDoc(myDocRef);
                if (myDocSnap.exists()) {
                    const data = myDocSnap.data();
                    if (data.sharedWalletOwnerId) {
                        localStorage.setItem('shared_wallet_owner_id', data.sharedWalletOwnerId);
                    } else {
                        localStorage.removeItem('shared_wallet_owner_id');
                    }
                    if (data.activeShareCode) {
                        localStorage.setItem('active_share_code', data.activeShareCode);
                    } else {
                        localStorage.removeItem('active_share_code');
                    }
                }
            } catch(e) {
                console.error("Error al cargar configuración de wallet compartida:", e);
            }
            
            updateLeaveWalletBtnVisibility();
            setupWalletListener();
            syncEnabled = true;
        } else {
            currentUser = null;
            syncEnabled = false;
            
            const userNameSpan = document.getElementById('userName');
            const loginBtn = document.getElementById('loginGoogleBtn');
            const logoutBtn = document.getElementById('logoutBtn');
            if (userNameSpan) userNameSpan.innerText = '';
            if (loginBtn) loginBtn.style.display = 'flex';
            if (logoutBtn) logoutBtn.style.display = 'none';
            
            // Mostrar barrera de login
            const barrier = document.getElementById('loginBarrier');
            if (barrier) barrier.style.display = 'flex';
            
            // Cancelar listener
            if (unsubscribeWalletListener) {
                unsubscribeWalletListener();
                unsubscribeWalletListener = null;
            }
        }
    });

    console.log("Firebase inicializado correctamente");
} catch (e) {
    console.warn("Firebase no disponible. Modo local.", e);
}

// ========== DATA STORES ==========
let transactions = [];
let accounts = [];
let categories = [];
let budgets = [];
let goals = [];
let usdHoldings = 0;
let usdHistory = [];
let btcHoldings = 0;
let btcHistory = [];
let solHoldings = 0;
let solHistory = [];
let bnbHoldings = 0;
let bnbHistory = [];
let nexoHoldings = 0;
let nexoHistory = [];
let cedearHoldings = {};
let cedearPrices = {};
let cedearCustomImages = {};
let cedearUSDExchange = 1;
let cedearSortBy = 'none'; // 'value', 'percent', 'none'
let accionSortBy = 'none'; // 'value', 'percent', 'none'
let cedearMeta = {}; // { 'TSLA|IOL': { broker: 'IOL', type: 'cedear' } }
let cedearBrokerNotes = {}; // { 'IOL': 'cuenta comitente #123' }
let cedearDeleted = {}; // { 'TSLA|IOL': { amount, price, broker, type, imageUrl, deletedAt } }
let cryptoIcons = {}; // { 'SOL': 'url', 'BNB': 'url', 'NEXO': 'url' }
let trades = [];
let deletedTransactionsStack = [];
let tradeChartInstance = null;
let currentTradeCalendarDate = new Date();
let chartTypes = {
    expense: 'bar',
    income: 'bar',
    budget: 'bar',
    expenseReport: 'bar'
};

// Helpers clave compuesta TICKER|BROKER
function cedearKey(ticker, broker) { return broker ? ticker + '|' + broker : ticker; }
function cedearFromKey(key) {
    const idx = key.indexOf('|');
    return idx < 0 ? { ticker: key, broker: '' } : { ticker: key.slice(0, idx), broker: key.slice(idx + 1) };
}
async function fileToBase64(file) {
    return new Promise(resolve => {
        const reader = new FileReader();
        reader.onload = e => resolve(e.target.result);
        reader.readAsDataURL(file);
    });
}
let expenseChartPeriod = 'monthly'; // 'daily', 'weekly', 'monthly'
const cedearImages = {
    'TSLA': 'https://logo.clearbit.com/tesla.com',
    'MSFT': 'https://logo.clearbit.com/microsoft.com',
    'AAPL': 'https://logo.clearbit.com/apple.com',
    'AMZN': 'https://logo.clearbit.com/amazon.com',
    'NVDA': 'https://logo.clearbit.com/nvidia.com',
    'YPF': 'https://logo.clearbit.com/ypf.com',
    'ALUAR': 'https://logo.clearbit.com/aluar.com.ar',
    'CAT': 'https://logo.clearbit.com/caterpillar.com',
    'BA': 'https://logo.clearbit.com/boeing.com',
    'KO': 'https://logo.clearbit.com/coca-cola.com',
    'MELI': 'https://logo.clearbit.com/mercadolibre.com',
    'META': 'https://logo.clearbit.com/meta.com',
    'GOOGL': 'https://logo.clearbit.com/google.com',
    'SHOP': 'https://logo.clearbit.com/shopify.com',
    'NKE': 'https://logo.clearbit.com/nike.com',
    // Acciones argentinas
    'YPF.BA': 'https://logo.clearbit.com/ypf.com',
    'GGAL.BA': 'https://logo.clearbit.com/ggal.com.ar',
    'PAMP.BA': 'https://logo.clearbit.com/pampaenergia.com',
    'COME.BA': 'https://logo.clearbit.com/sociedad-comercial-del-plata.com',
    'TXAR.BA': 'https://logo.clearbit.com/ternium.com',
    'ALUA.BA': 'https://logo.clearbit.com/aluar.com.ar',
    'BMA.BA': 'https://logo.clearbit.com/banco-macro.com.ar',
    'BBAR.BA': 'https://logo.clearbit.com/bbva.com.ar'
};
let dolarMEP = 1000; // fallback
let dolarBlueCompra = 0;
let dolarBlueVenta = 0;

const ALPHA_VANTAGE_KEY = '1RW4YGC5ZFFQHGA6'; // ← reemplazá con tu key

// Ratios BYMA completos del PDF actualizado 16/4/2026
const BYMA_RATIOS = {
    AABA:3, AAL:2, AAP:14, AAPL:20, ABBV:10, ABEV:0.333, ABT:4, ACN:75,
    ADBE:44, ADP:6, AMD:10, AMGN:30, AMZN:144, ARKK:10, ARM:27, ASML:146,
    AVGO:39, AXP:15, AZN:4, BA:24, BABA:9, BAK:2, BIIB:13, BK:2,
    BKNG:700, BMY:3, BP:5, BRKB:22, BX:30, C:3, CAR:26, CAT:20,
    CCL:3, CEG:45, CIBR:10, CL:3, CLS:20, COIN:27, COPX:14, COST:48,
    CRM:18, CRWV:27, CSCO:5, CVS:15, CVX:16, DAL:8, DD:5, DE:40,
    DECK:25, DEO:6, DHR:54, DIA:20, DISN:12, DOCU:22, DOW:6, EA:14,
    EBAY:2, ECL:56, EEM:5, EFA:18, EFX:16, EQNR:6, ERIC:2, ERJ:1,
    ESGU:30, ETHA:5, ETSY:16, EWJ:14, EWY:50, EWZ:2, F:1, FCX:3,
    FDX:10, FSLR:18, FXI:5, GDX:10, GE:8, GILD:4, GLD:50, GLOB:18,
    GM:6, GOOGL:58, GS:13, GT:2, HAL:2, HD:32, HOG:3, HON:8,
    HOOD:29, HPQ:1, HSBC:2, HSY:21, HWM:1, IBB:27, IBIT:10, IBM:15,
    ICLN:5, IEMG:12, IFF:12, IJH:12, ILF:6, INFY:1, ING:3, INTC:5,
    IP:4, IREN:12, ISRG:90, ITA:50, ITUB:1, IVE:40, IVV:692, IVW:20,
    IWM:10, JCI:2, JD:4, JNJ:15, JPM:15, KB:2, KGC:1, KMB:6,
    KO:5, KOFM:2, LAC:1, LFC:2, LLY:56, LMT:20, LRCX:56, LVS:2,
    MA:33, MCD:24, MDLZ:15, MDT:4, MELI:120, META:24, MMM:10, MO:4,
    MOS:5, MRK:5, MRNA:19, MRVL:14, MSFT:30, MSI:20, MSTR:20, MU:5,
    NEM:3, NFLX:48, NIO:4, NKE:12, NOW:172, NTES:14, NUE:16, NVDA:24,
    NVS:4, OKLO:28, ORCL:3, ORLY:222, OXY:5, PAAS:3, PANW:50, PBR:1,
    PEP:18, PFE:4, PG:15, PINS:7, PLTR:3, PM:18, PYPL:8, QCOM:11,
    QQQ:20, RBLX:2, RIO:8, RIOT:3, RKLB:12, ROKU:13, ROST:4, RSP:30,
    RTX:5, SAP:6, SATL:1, SBUX:12, SCHW:13, SE:32, SHEL:2, SHOP:107, SLB:3,
    SLV:6, SMH:50, SNAP:1, SNOW:30, SONY:8, SPGI:45, SPOT:28, SPXL:25,
    SPY:20, STLA:5, STNE:3, SWKS:21, SYY:8, T:3, TEAM:47, TEM:12,
    TGT:24, TJX:22, TM:15, TMO:22, TMUS:33, TQQQ:25, TSLA:15, TSM:9,
    TTE:3, TWLO:36, TXN:5, UAL:5, UBER:2, UL:3, UNH:33, UNP:20,
    UPST:5, URA:5, USB:5, USO:15, V:18, VALE:2, VEA:10, VIG:39,
    VIST:3, VOD:1, VRTX:101, VST:26, VXX:5, VZ:4, WBA:3, WFC:5,
    WMT:18, XLB:18, XLC:19, XLE:2, XLF:2, XLI:28, XLK:46, XLP:16,
    XLRE:9, XLV:29, XLY:43, XME:30, XOM:10, XP:4, XPEV:4, YPF:1,
    ZM:47, ALUAR:1, BIDU:11, BIOX:1, GFI:1, GRMN:3, GSK:4,
    HDB:2, HMC:1, HMY:1, JMIA:1, JOYY:5, KEP:1, NG:0.25, NGG:2,
    NLM:2, NMR:1, NOKA:1, NSAN:1, RACE:83, RGTI:2, SNA:6, SNP:3,
    SPCE:0.5, STNE:3, SUZ:1, TIIAY:1, TIMB:1, TRIP:2, TRVV:6,
    TTM:1, TV:3, TWTR:2, TXR:4, UGP:1, UN:2, URBN:2, YELP:2, YZCA:2,
    // Acciones argentinas (ratio 1, precios en ARS)
    'YPF.BA':1, 'GGAL.BA':1, 'PAMP.BA':1, 'COME.BA':1, 'TXAR.BA':1, 'ALUA.BA':1, 'BMA.BA':1, 'BBAR.BA':1
};

const defaultCedears = Object.keys(BYMA_RATIOS);

// ════ ACCIONES ARGENTINAS (MERVAL) ════════════════════════════
const MERVAL_STOCKS = {
    // Panel Líder
    'ALUA':  { name: 'Aluar Aluminio',         panel: 'Panel Líder',   logo: 'https://logo.clearbit.com/aluar.com.ar' },
    'BBAR':  { name: 'BBVA Argentina',          panel: 'Panel Líder',   logo: 'https://logo.clearbit.com/bbva.com.ar' },
    'BMA':   { name: 'Banco Macro',             panel: 'Panel Líder',   logo: 'https://logo.clearbit.com/macro.com.ar' },
    'BYMA':  { name: 'BYMA',                    panel: 'Panel Líder',   logo: 'https://logo.clearbit.com/byma.com.ar' },
    'CEPU':  { name: 'Central Puerto',          panel: 'Panel Líder',   logo: 'https://logo.clearbit.com/centralpuerto.com' },
    'COME':  { name: 'Com. del Plata',          panel: 'Panel Líder',   logo: '' },
    'CRES':  { name: 'Cresud',                  panel: 'Panel Líder',   logo: 'https://logo.clearbit.com/cresud.com.ar' },
    'CVH':   { name: 'Cablevision Holding',     panel: 'Panel Líder',   logo: 'https://logo.clearbit.com/cablevision.com.ar' },
    'EDN':   { name: 'Edenor',                  panel: 'Panel Líder',   logo: 'https://logo.clearbit.com/edenor.com' },
    'GGAL':  { name: 'Grupo Fin. Galicia',      panel: 'Panel Líder',   logo: 'https://logo.clearbit.com/bancogalicia.com.ar' },
    'HARG':  { name: 'Holcim Argentina',        panel: 'Panel Líder',   logo: 'https://logo.clearbit.com/holcim.com' },
    'INVJ':  { name: 'Inv. y Representaciones', panel: 'Panel Líder',   logo: '' },
    'IRSA':  { name: 'IRSA',                    panel: 'Panel Líder',   logo: 'https://logo.clearbit.com/irsa.com.ar' },
    'LOMA':  { name: 'Loma Negra',              panel: 'Panel Líder',   logo: 'https://logo.clearbit.com/lomanegra.com' },
    'METR':  { name: 'MetroGAS',                panel: 'Panel Líder',   logo: 'https://logo.clearbit.com/metrogas.com.ar' },
    'MIRG':  { name: 'Mirgor',                  panel: 'Panel Líder',   logo: '' },
    'PAMP':  { name: 'Pampa Energia',           panel: 'Panel Líder',   logo: 'https://logo.clearbit.com/pampaenergia.com' },
    'SUPV':  { name: 'Grupo Supervielle',       panel: 'Panel Líder',   logo: 'https://logo.clearbit.com/supervielle.com.ar' },
    'TECO2': { name: 'Telecom Argentina',       panel: 'Panel Líder',   logo: 'https://logo.clearbit.com/telecom.com.ar' },
    'TGNO4': { name: 'TGN',                     panel: 'Panel Líder',   logo: '' },
    'TGSU2': { name: 'TGS',                     panel: 'Panel Líder',   logo: 'https://logo.clearbit.com/tgs.com.ar' },
    'TXAR':  { name: 'Ternium Argentina',       panel: 'Panel Líder',   logo: 'https://logo.clearbit.com/terniumargentina.com.ar' },
    'VALO':  { name: 'Grupo Valores',           panel: 'Panel Líder',   logo: '' },
    'YPF':   { name: 'YPF',                     panel: 'Panel Líder',   logo: 'https://logo.clearbit.com/ypf.com' },
    // Panel General
    'AGRO':  { name: 'Agrometal',               panel: 'Panel General', logo: '' },
    'AUSO':  { name: 'Autopistas del Sol',      panel: 'Panel General', logo: '' },
    'BOLT':  { name: 'Boldt',                   panel: 'Panel General', logo: '' },
    'CAPX':  { name: 'Capex',                   panel: 'Panel General', logo: '' },
    'CGPA2': { name: 'Garovaglio & Zorr.',      panel: 'Panel General', logo: '' },
    'CTIO':  { name: 'Consultatio',             panel: 'Panel General', logo: 'https://logo.clearbit.com/consultatio.com.ar' },
    'DYCA':  { name: 'Dycasa',                  panel: 'Panel General', logo: '' },
    'FERR':  { name: 'Ferrum',                  panel: 'Panel General', logo: '' },
    'GBAN':  { name: 'Gas Natural BAN',         panel: 'Panel General', logo: '' },
    'GRIM':  { name: 'Grimoldi',                panel: 'Panel General', logo: 'https://logo.clearbit.com/grimoldi.com.ar' },
    'MOLA':  { name: 'Molinos Argentina',       panel: 'Panel General', logo: 'https://logo.clearbit.com/molinos.com.ar' },
    'MOLI':  { name: 'Molinos Agro',            panel: 'Panel General', logo: '' },
    'MORI':  { name: 'Morixe Hermanos',         panel: 'Panel General', logo: '' },
    'MPLM':  { name: 'Multipolar',              panel: 'Panel General', logo: '' },
    'RICH':  { name: 'Lab. Richmond',           panel: 'Panel General', logo: 'https://logo.clearbit.com/richmond.com.ar' },
    'RIGO':  { name: 'Rigolleau',               panel: 'Panel General', logo: '' },
    'ROSE':  { name: 'Roses S.A.',              panel: 'Panel General', logo: '' },
    'SEMI':  { name: 'INVAP',                   panel: 'Panel General', logo: '' },
    'TRAN':  { name: 'Transener',               panel: 'Panel General', logo: 'https://logo.clearbit.com/transener.com.ar' },
};

// Categorías por defecto con imagen
const defaultCategories = [
    { id: "c1", name: "Salud", color: "#3b82f6", imageUrl: "https://cdn-icons-png.flaticon.com/512/3135/3135715.png" },
    { id: "c2", name: "Comida", color: "#10b981", imageUrl: "https://cdn-icons-png.flaticon.com/512/1046/1046784.png" },
    { id: "c3", name: "Hogar", color: "#8b5cf6", imageUrl: "https://cdn-icons-png.flaticon.com/512/3075/3075977.png" },
    { id: "c4", name: "Transporte", color: "#f59e0b", imageUrl: "https://cdn-icons-png.flaticon.com/512/3096/3096962.png" },
    { id: "c5", name: "Entretenimiento", color: "#ec4899", imageUrl: "https://cdn-icons-png.flaticon.com/512/1047/1047567.png" },
    { id: "c6", name: "Educación", color: "#06b6d4", imageUrl: "https://cdn-icons-png.flaticon.com/512/2906/2906224.png" },
    { id: "c7", name: "Salario", color: "#10b981", imageUrl: "https://cdn-icons-png.flaticon.com/512/3135/3135761.png" },
    { id: "c8", name: "Inversiones", color: "#3b82f6", imageUrl: "https://cdn-icons-png.flaticon.com/512/784/784696.png" }
];

const defaultAccounts = [
    { id: "a1", name: "Principal", balance: 0, icon: "fa-wallet", color: "bg-emerald-100 text-emerald-600", imageUrl: "https://cdn-icons-png.flaticon.com/512/3135/3135715.png" }
];

let currentUser = null;
let syncEnabled = false;

// ========== INICIALIZACIÓN LOCAL ==========
function initializeData() {
    try {
        const savedTransactions = localStorage.getItem('finanzas_transactions');
        const savedAccounts = localStorage.getItem('finanzas_accounts');
        const savedCategories = localStorage.getItem('finanzas_categories');
        const savedBudgets = localStorage.getItem('finanzas_budgets');
        const savedGoals = localStorage.getItem('finanzas_goals');
        const savedUsd = localStorage.getItem('finanzas_usd');
        const savedUsdHistory = localStorage.getItem('finanzas_usd_history');
        const savedBtc = localStorage.getItem('finanzas_btc');
        const savedBtcHistory = localStorage.getItem('finanzas_btc_history');
        const savedSol = localStorage.getItem('finanzas_sol');
        const savedSolHistory = localStorage.getItem('finanzas_sol_history');
        const savedBnb = localStorage.getItem('finanzas_bnb');
        const savedBnbHistory = localStorage.getItem('finanzas_bnb_history');
        const savedNexo = localStorage.getItem('finanzas_nexo');
        const savedNexoHistory = localStorage.getItem('finanzas_nexo_history');
        const savedCedears = localStorage.getItem('finanzas_cedear_holdings');
        const savedCedearPrices = localStorage.getItem('finanzas_cedear_prices');
        const savedCedearImages = localStorage.getItem('finanzas_cedear_custom_images');
        const savedCedearMeta = localStorage.getItem('finanzas_cedear_meta');
        const savedBrokerNotes = localStorage.getItem('finanzas_broker_notes');
        const savedDeleted = localStorage.getItem('finanzas_cedear_deleted');
        const savedCryptoIcons = localStorage.getItem('finanzas_crypto_icons');
        const savedTrades = localStorage.getItem('finanzas_trades');

        transactions = savedTransactions ? JSON.parse(savedTransactions) : [];
        accounts = savedAccounts ? JSON.parse(savedAccounts) : JSON.parse(JSON.stringify(defaultAccounts));
        categories = savedCategories ? JSON.parse(savedCategories) : JSON.parse(JSON.stringify(defaultCategories));
        budgets = savedBudgets ? JSON.parse(savedBudgets) : [];
        goals = savedGoals ? JSON.parse(savedGoals) : [];
          usdHoldings = savedUsd ? parseFloat(savedUsd) : 0;
          usdHistory = savedUsdHistory ? JSON.parse(savedUsdHistory) : [];
          btcHoldings = savedBtc ? parseFloat(savedBtc) : 0;
          btcHistory = savedBtcHistory ? JSON.parse(savedBtcHistory) : [];
          solHoldings = savedSol ? parseFloat(savedSol) : 0;
          solHistory = savedSolHistory ? JSON.parse(savedSolHistory) : [];
          bnbHoldings = savedBnb ? parseFloat(savedBnb) : 0;
          bnbHistory = savedBnbHistory ? JSON.parse(savedBnbHistory) : [];
          nexoHoldings = savedNexo ? parseFloat(savedNexo) : 0;
          nexoHistory = savedNexoHistory ? JSON.parse(savedNexoHistory) : [];
          cedearHoldings = savedCedears ? JSON.parse(savedCedears) : {};
          cedearPrices = savedCedearPrices ? JSON.parse(savedCedearPrices) : {};
          cedearCustomImages = savedCedearImages ? JSON.parse(savedCedearImages) : {};
          cedearMeta = savedCedearMeta ? JSON.parse(savedCedearMeta) : {};
          cedearBrokerNotes = savedBrokerNotes ? JSON.parse(savedBrokerNotes) : {};
          cedearDeleted = savedDeleted ? JSON.parse(savedDeleted) : {};
          cryptoIcons = savedCryptoIcons ? JSON.parse(savedCryptoIcons) : {};
          trades = savedTrades ? JSON.parse(savedTrades) : [];

        if (!Array.isArray(transactions)) transactions = [];
        if (!Array.isArray(accounts)) accounts = JSON.parse(JSON.stringify(defaultAccounts));
        if (!Array.isArray(categories)) categories = JSON.parse(JSON.stringify(defaultCategories));
        if (!Array.isArray(budgets)) budgets = [];
        if (!Array.isArray(goals)) goals = [];
          if (!Array.isArray(usdHistory)) usdHistory = [];
          if (!Array.isArray(btcHistory)) btcHistory = [];
          if (!Array.isArray(solHistory)) solHistory = [];
          if (!Array.isArray(bnbHistory)) bnbHistory = [];
          if (!Array.isArray(nexoHistory)) nexoHistory = [];
          if (!Array.isArray(trades)) trades = [];
          if (typeof cedearHoldings !== 'object') cedearHoldings = {};
          if (typeof cedearPrices !== 'object') cedearPrices = {};

        recalculateAllBalances();
        saveToLocalStorage();
    } catch(e) {
        console.error("Error inicializando datos:", e);
        transactions = [];
        accounts = JSON.parse(JSON.stringify(defaultAccounts));
        categories = JSON.parse(JSON.stringify(defaultCategories));
        budgets = [];
        goals = [];
        usdHoldings = 0;
        usdHistory = [];
        btcHoldings = 0;
        btcHistory = [];
        solHoldings = 0;
        solHistory = [];
        bnbHoldings = 0;
        bnbHistory = [];
        nexoHoldings = 0;
        nexoHistory = [];
        trades = [];
        recalculateAllBalances();
        saveToLocalStorage();
    }
}

function saveToLocalStorage() {
    localStorage.setItem('finanzas_transactions', JSON.stringify(transactions));
    localStorage.setItem('finanzas_accounts', JSON.stringify(accounts));
    localStorage.setItem('finanzas_categories', JSON.stringify(categories));
    localStorage.setItem('finanzas_budgets', JSON.stringify(budgets));
    localStorage.setItem('finanzas_goals', JSON.stringify(goals));
    localStorage.setItem('finanzas_usd', usdHoldings.toString());
    localStorage.setItem('finanzas_usd_history', JSON.stringify(usdHistory));
    localStorage.setItem('finanzas_btc', btcHoldings.toString());
    localStorage.setItem('finanzas_btc_history', JSON.stringify(btcHistory));
    localStorage.setItem('finanzas_sol', solHoldings.toString());
    localStorage.setItem('finanzas_sol_history', JSON.stringify(solHistory));
    localStorage.setItem('finanzas_bnb', bnbHoldings.toString());
    localStorage.setItem('finanzas_bnb_history', JSON.stringify(bnbHistory));
    localStorage.setItem('finanzas_nexo', nexoHoldings.toString());
    localStorage.setItem('finanzas_nexo_history', JSON.stringify(nexoHistory));
    localStorage.setItem('finanzas_cedear_holdings', JSON.stringify(cedearHoldings));
    localStorage.setItem('finanzas_cedear_prices', JSON.stringify(cedearPrices));
    localStorage.setItem('finanzas_cedear_custom_images', JSON.stringify(cedearCustomImages));
    localStorage.setItem('finanzas_cedear_meta', JSON.stringify(cedearMeta));
    localStorage.setItem('finanzas_broker_notes', JSON.stringify(cedearBrokerNotes));
    localStorage.setItem('finanzas_cedear_deleted', JSON.stringify(cedearDeleted));
    localStorage.setItem('finanzas_crypto_icons', JSON.stringify(cryptoIcons));
    localStorage.setItem('finanzas_trades', JSON.stringify(trades));
}

function recalculateAllBalances() {
    if (!Array.isArray(accounts)) accounts = [];
    accounts.forEach(acc => acc.balance = 0);
    if (!Array.isArray(transactions)) transactions = [];
    transactions.forEach(t => {
        if (t.type === 'transferencia') {
            const srcAcc = accounts.find(a => a.id === t.accId);
            const destAcc = accounts.find(a => a.id === t.destAccId);
            const amount = parseFloat(t.amount);
            if (srcAcc) srcAcc.balance -= amount;
            if (destAcc) destAcc.balance += amount;
        } else {
            const acc = accounts.find(a => a.id === t.accId);
            if (acc) {
                const amount = parseFloat(t.amount);
                if (t.type === 'ingreso') acc.balance += amount;
                else acc.balance -= amount;
            }
        }
    });
}

// ========== SINCRONIZACIÓN CON FIRESTORE ==========
// ========== HELPERS DE WALLET COMPARTIDA ==========
let unsubscribeWalletListener = null;
// Evita que syncToCloud() pise los datos reales de la nube con el estado local
// (posiblemente vacío/desactualizado) antes de que llegue el primer snapshot real.
let cloudSnapshotReady = false;

function getActiveWalletUserId() {
    const sharedId = localStorage.getItem('shared_wallet_owner_id');
    return sharedId || (currentUser ? currentUser.uid : null);
}

function updateLeaveWalletBtnVisibility() {
    const leaveBtn = document.getElementById('leaveWalletBtn');
    if (leaveBtn) {
        const hasSharedWallet = localStorage.getItem('shared_wallet_owner_id') !== null;
        leaveBtn.style.display = hasSharedWallet ? 'flex' : 'none';
    }
}

async function leaveSharedWallet() {
    if (!firebaseEnabled) return;
    localStorage.removeItem('shared_wallet_owner_id');
    localStorage.removeItem('active_share_code');
    
    if (currentUser) {
        try {
            const myDocRef = doc(db, 'users', currentUser.uid);
            await setDoc(myDocRef, {
                sharedWalletOwnerId: null,
                activeShareCode: null
            }, { merge: true });
        } catch(e) {
            console.error("Error al limpiar configuración en la nube:", e);
        }
    }
    
    updateLeaveWalletBtnVisibility();
    setupWalletListener();
    showToast("Volviste a tu wallet personal", "success");
}

function setupWalletListener() {
    if (unsubscribeWalletListener) {
        unsubscribeWalletListener();
        unsubscribeWalletListener = null;
    }
    cloudSnapshotReady = false;

    if (!firebaseEnabled || !currentUser) return;

    const targetUserId = getActiveWalletUserId();
    const userDocRef = doc(db, 'users', targetUserId);

    unsubscribeWalletListener = onSnapshot(userDocRef, (docSnap) => {
        cloudSnapshotReady = true;
        if (docSnap.exists()) {
            const data = docSnap.data();
            
            // Evitamos sobreescribir si la escritura pendiente proviene de esta pestaña
            if (docSnap.metadata.hasPendingWrites) return;
            
            transactions = Array.isArray(data.transactions) ? data.transactions : [];
            accounts = Array.isArray(data.accounts) ? data.accounts : [];
            categories = Array.isArray(data.categories) ? data.categories : [];
            budgets = Array.isArray(data.budgets) ? data.budgets : [];
            goals = Array.isArray(data.goals) ? data.goals : [];
            usdHoldings = typeof data.usdHoldings === 'number' ? data.usdHoldings : 0;
            usdHistory = Array.isArray(data.usdHistory) ? data.usdHistory : [];
            btcHoldings = typeof data.btcHoldings === 'number' ? data.btcHoldings : 0;
            btcHistory = Array.isArray(data.btcHistory) ? data.btcHistory : [];
            solHoldings = typeof data.solHoldings === 'number' ? data.solHoldings : 0;
            solHistory = Array.isArray(data.solHistory) ? data.solHistory : [];
            bnbHoldings = typeof data.bnbHoldings === 'number' ? data.bnbHoldings : 0;
            bnbHistory = Array.isArray(data.bnbHistory) ? data.bnbHistory : [];
            nexoHoldings = typeof data.nexoHoldings === 'number' ? data.nexoHoldings : 0;
            nexoHistory = Array.isArray(data.nexoHistory) ? data.nexoHistory : [];
            cedearHoldings = typeof data.cedearHoldings === 'object' ? data.cedearHoldings : {};
            cedearPrices = typeof data.cedearPrices === 'object' ? data.cedearPrices : {};
            cedearCustomImages = typeof data.cedearCustomImages === 'object' ? data.cedearCustomImages : {};
            cedearMeta = typeof data.cedearMeta === 'object' ? data.cedearMeta : {};
            cedearBrokerNotes = typeof data.cedearBrokerNotes === 'object' ? data.cedearBrokerNotes : {};
            cedearDeleted = typeof data.cedearDeleted === 'object' ? data.cedearDeleted : {};
            cryptoIcons = typeof data.cryptoIcons === 'object' ? data.cryptoIcons : {};
            trades = Array.isArray(data.trades) ? data.trades : [];
            
            setTimeout(applyAllCryptoIcons, 100);
            recalculateAllBalances();
            saveToLocalStorage();
            refreshAllViews();
            
            showToast("Datos sincronizados en tiempo real", "success");
        } else {
            if (targetUserId === currentUser.uid) {
                // Si el documento de mi propia wallet no existe en la nube, pero tengo datos locales, los subimos a la nube
                const hasLocalData = (transactions && transactions.length > 0) ||
                                     (usdHoldings > 0) ||
                                     (btcHoldings > 0) ||
                                     (solHoldings > 0) ||
                                     (bnbHoldings > 0) ||
                                     (nexoHoldings > 0) ||
                                     (cedearHoldings && Object.keys(cedearHoldings).length > 0) ||
                                     (accounts && accounts.length > 1) ||
                                     (budgets && budgets.length > 0) ||
                                     (goals && goals.length > 0);
                                     
                if (hasLocalData) {
                    console.log("El documento no existe en la nube, pero hay datos locales. Subiendo datos locales...");
                    syncEnabled = true;
                    syncToCloud();
                } else {
                    // Si realmente no hay nada local, inicializamos con defaults limpios
                    transactions = [];
                    accounts = JSON.parse(JSON.stringify(defaultAccounts));
                    categories = JSON.parse(JSON.stringify(defaultCategories));
                    budgets = [];
                    goals = [];
                    usdHoldings = 0;
                    usdHistory = [];
                    btcHoldings = 0;
                    btcHistory = [];
                    solHoldings = 0;
                    solHistory = [];
                    bnbHoldings = 0;
                    bnbHistory = [];
                    nexoHoldings = 0;
                    nexoHistory = [];
                    recalculateAllBalances();
                    saveToLocalStorage();
                    refreshAllViews();
                }
            } else {
                console.warn("La wallet compartida no existe en la nube:", targetUserId);
            }
        }
    }, (error) => {
        console.error("Error en el listener de tiempo real:", error);
    });
}

// ========== SINCRONIZACIÓN CON FIRESTORE ==========
async function syncToCloud() {
    if (!firebaseEnabled || !currentUser || !syncEnabled) return;
    if (!cloudSnapshotReady) {
        console.warn("Sync a la nube pausado: todavía no se cargó el estado real de la nube (evita sobreescribir con datos locales desactualizados).");
        return;
    }
    try {
        const targetUserId = getActiveWalletUserId();
        const userDocRef = doc(db, 'users', targetUserId);
        
        const payload = {
            transactions, accounts, categories, budgets, goals, usdHoldings, usdHistory, btcHoldings, btcHistory,
            solHoldings, solHistory, bnbHoldings, bnbHistory, nexoHoldings, nexoHistory,
            cedearHoldings, cedearPrices, cedearCustomImages, cedearMeta, cedearBrokerNotes, cedearDeleted, cryptoIcons,
            trades,
            lastUpdated: new Date().toISOString()
        };
        
        const activeShareCode = localStorage.getItem('active_share_code');
        if (activeShareCode) {
            payload.shareCode = activeShareCode;
        }
        
        await setDoc(userDocRef, payload);
    } catch (e) { console.error("Error al sincronizar con la nube:", e); }
}

async function loadFromCloud() {
    setupWalletListener();
}

// ========== IMPORT/EXPORT ==========
function importFromJSON(jsonData) {
    try {
        const data = JSON.parse(jsonData);
        if (data.transactions && Array.isArray(data.transactions)) transactions = data.transactions;
        if (data.accounts && Array.isArray(data.accounts)) accounts = data.accounts;
        if (data.categories && Array.isArray(data.categories)) categories = data.categories;
        if (data.budgets && Array.isArray(data.budgets)) budgets = data.budgets;
        if (data.goals && Array.isArray(data.goals)) goals = data.goals;
        if (typeof data.usdHoldings === 'number') usdHoldings = data.usdHoldings;
        if (data.usdHistory && Array.isArray(data.usdHistory)) usdHistory = data.usdHistory;
        if (typeof data.btcHoldings === 'number') btcHoldings = data.btcHoldings;
        if (data.btcHistory && Array.isArray(data.btcHistory)) btcHistory = data.btcHistory;
        if (typeof data.solHoldings === 'number') solHoldings = data.solHoldings;
        if (data.solHistory && Array.isArray(data.solHistory)) solHistory = data.solHistory;
        if (typeof data.bnbHoldings === 'number') bnbHoldings = data.bnbHoldings;
        if (data.bnbHistory && Array.isArray(data.bnbHistory)) bnbHistory = data.bnbHistory;
        if (typeof data.nexoHoldings === 'number') nexoHoldings = data.nexoHoldings;
        if (data.nexoHistory && Array.isArray(data.nexoHistory)) nexoHistory = data.nexoHistory;
        if (data.cedearHoldings && typeof data.cedearHoldings === 'object') cedearHoldings = data.cedearHoldings;
        if (data.cedearPrices && typeof data.cedearPrices === 'object') cedearPrices = data.cedearPrices;
        if (data.cedearCustomImages && typeof data.cedearCustomImages === 'object') cedearCustomImages = data.cedearCustomImages;
        if (data.cedearMeta && typeof data.cedearMeta === 'object') cedearMeta = data.cedearMeta;
        if (data.cedearBrokerNotes && typeof data.cedearBrokerNotes === 'object') cedearBrokerNotes = data.cedearBrokerNotes;
        if (data.cedearDeleted && typeof data.cedearDeleted === 'object') cedearDeleted = data.cedearDeleted;
        if (data.cryptoIcons && typeof data.cryptoIcons === 'object') cryptoIcons = data.cryptoIcons;
        if (data.trades && Array.isArray(data.trades)) trades = data.trades;
        recalculateAllBalances();
        saveToLocalStorage();
        syncToCloud();
        refreshAllViews();
        showToast('Importación exitosa', 'success');
        return true;
    } catch (error) {
        showToast('Error al importar', 'error');
        return false;
    }
}

function exportToJSON() {
    const exportData = {
        transactions, accounts, categories, budgets, goals, usdHoldings, usdHistory, btcHoldings, btcHistory,
        solHoldings, solHistory, bnbHoldings, bnbHistory, nexoHoldings, nexoHistory,
        cedearHoldings, cedearPrices, cedearCustomImages, cedearMeta, cedearBrokerNotes, cedearDeleted, cryptoIcons,
        trades, exportDate: new Date().toISOString()
    };
    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `wallet_backup_${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('Backup exportado', 'success');
}

// ========== CRUD TRANSACCIONES ==========
function addTransaction(transaction) {
    const newTransaction = {
        id: 'tx-' + Date.now() + '-' + Math.random().toString(36).substr(2, 9),
        amount: parseFloat(transaction.amount),
        originalAmount: transaction.originalAmount || parseFloat(transaction.amount),
        catId: transaction.type === 'transferencia' ? null : transaction.catId,
        accId: transaction.accId,
        destAccId: transaction.type === 'transferencia' ? transaction.destAccId : null,
        note: transaction.note || '',
        type: transaction.type,
        date: transaction.date,
        discount: transaction.type === 'transferencia' ? false : (transaction.discount || false),
        discountPercent: transaction.type === 'transferencia' ? 0 : (transaction.discountPercent || 0),
        discountFixed: transaction.type === 'transferencia' ? 0 : (transaction.discountFixed || 0),
        currency: transaction.currency || 'ARS'
    };
    transactions.push(newTransaction);
    recalculateAllBalances();
    saveToLocalStorage();
    syncToCloud();
    refreshAllViews();
    showToast('Transacción guardada', 'success');
    return newTransaction;
}

function updateTransaction(id, updatedData) {
    const index = transactions.findIndex(t => t.id === id);
    if (index === -1) return null;
    const old = transactions[index];
    transactions[index] = { 
        ...old, 
        ...updatedData, 
        amount: parseFloat(updatedData.amount),
        destAccId: updatedData.type === 'transferencia' ? updatedData.destAccId : null,
        catId: updatedData.type === 'transferencia' ? null : updatedData.catId
    };
    recalculateAllBalances();
    saveToLocalStorage();
    syncToCloud();
    refreshAllViews();
    showToast('Transacción actualizada', 'success');
    return transactions[index];
}

function deleteTransaction(id) {
    const t = transactions.find(tx => tx.id === id);
    if (!t) return false;
    
    // Guardar en la pila de deshacer
    deletedTransactionsStack.push(t);
    if (deletedTransactionsStack.length > 10) {
        deletedTransactionsStack.shift(); // limitar a 10
    }
    
    transactions = transactions.filter(tx => tx.id !== id);
    recalculateAllBalances();
    saveToLocalStorage();
    syncToCloud();
    refreshAllViews();
    updateUndoButtonVisibility();
    showToast('Transacción eliminada. Podés deshacer desde la barra superior.', 'success');
    return true;
}

// ========== CRUD CUENTAS ==========
function addAccount(account) {
    const newAccount = {
        id: 'acc-' + Date.now() + '-' + Math.random().toString(36).substr(2, 9),
        name: account.name,
        balance: 0,
        icon: account.icon || 'fa-wallet',
        color: account.color || 'bg-emerald-100 text-emerald-600',
        imageUrl: account.imageUrl || ''
    };
    accounts.push(newAccount);
    saveToLocalStorage();
    syncToCloud();
    refreshAllViews();
    showToast('Billetera creada', 'success');
    return newAccount;
}

function updateAccount(id, updatedData) {
    const index = accounts.findIndex(a => a.id === id);
    if (index === -1) return null;
    accounts[index] = { ...accounts[index], ...updatedData };
    saveToLocalStorage();
    syncToCloud();
    refreshAllViews();
    showToast('Billetera actualizada', 'success');
    return accounts[index];
}

function deleteAccount(id) {
    if (transactions.some(t => t.accId === id)) {
        showToast('No se puede eliminar: tiene transacciones', 'error');
        return false;
    }
    accounts = accounts.filter(a => a.id !== id);
    saveToLocalStorage();
    syncToCloud();
    refreshAllViews();
    showToast('Billetera eliminada', 'success');
    return true;
}

// ========== CRUD CATEGORÍAS ==========
function addCategory(category) {
    const newCategory = {
        id: 'cat-' + Date.now() + '-' + Math.random().toString(36).substr(2, 9),
        name: category.name,
        color: category.color || '#10b981',
        imageUrl: category.imageUrl || '',
        parentId: category.parentId || null,
    };
    categories.push(newCategory);
    saveToLocalStorage();
    syncToCloud();
    refreshAllViews();
    showToast('Categoría creada', 'success');
    return newCategory;
}

function updateCategory(id, updatedData) {
    const index = categories.findIndex(c => c.id === id);
    if (index === -1) return null;
    categories[index] = { ...categories[index], ...updatedData };
    saveToLocalStorage();
    syncToCloud();
    refreshAllViews();
    showToast('Categoría actualizada', 'success');
    return categories[index];
}

function deleteCategory(id) {
    if (transactions.some(t => t.catId === id)) {
        showToast('No se puede eliminar: tiene transacciones', 'error');
        return false;
    }
    if (categories.some(c => c.parentId === id)) {
        showToast('No se puede eliminar: tiene subcategorías. Eliminá las subcategorías primero.', 'error');
        return false;
    }
    categories = categories.filter(c => c.id !== id);
    saveToLocalStorage();
    syncToCloud();
    refreshAllViews();
    showToast('Categoría eliminada', 'success');
    return true;
}

// ========== CRUD PRESUPUESTOS ==========
function addBudget(budget) {
    const newBudget = {
        id: 'bud-' + Date.now(),
        categoryId: budget.categoryId,
        amount: parseFloat(budget.amount),
        month: budget.month,
        dueDate: budget.dueDate || null
    };
    budgets.push(newBudget);
    saveToLocalStorage();
    syncToCloud();
    refreshAllViews();
    showToast('Presupuesto guardado', 'success');
}

function updateBudget(id, updatedData) {
    const index = budgets.findIndex(b => b.id === id);
    if (index === -1) return null;
    budgets[index] = { ...budgets[index], ...updatedData };
    saveToLocalStorage();
    syncToCloud();
    refreshAllViews();
    showToast('Presupuesto actualizado', 'success');
    return budgets[index];
}

function deleteBudget(id) {
    budgets = budgets.filter(b => b.id !== id);
    saveToLocalStorage();
    syncToCloud();
    refreshAllViews();
    showToast('Presupuesto eliminado', 'success');
}

// ========== CRUD METAS ==========
function addGoal(goal) {
    const newGoal = {
        id: 'goal-' + Date.now(),
        name: goal.name,
        targetAmount: parseFloat(goal.targetAmount),
        currentAmount: 0,
        color: goal.color || '#3b82f6',
        imageUrl: goal.imageUrl || ''
    };
    goals.push(newGoal);
    saveToLocalStorage();
    syncToCloud();
    refreshAllViews();
    showToast('Meta creada', 'success');
}

function updateGoal(id, updatedData) {
    const index = goals.findIndex(g => g.id === id);
    if (index === -1) return null;
    goals[index] = { ...goals[index], ...updatedData };
    saveToLocalStorage();
    syncToCloud();
    refreshAllViews();
    showToast('Meta actualizada', 'success');
    return goals[index];
}

function deleteGoal(id) {
    goals = goals.filter(g => g.id !== id);
    saveToLocalStorage();
    syncToCloud();
    refreshAllViews();
    showToast('Meta eliminada', 'success');
}

// ========== BITCOIN con saldo acumulado ==========
let currentBTCPriceUSD = 0, currentBTCPriceARS = 0;
let currentSOLPriceUSD = 0, currentSOLPriceARS = 0;
let currentBNBPriceUSD = 0, currentBNBPriceARS = 0;
let currentNEXOPriceUSD = 0, currentNEXOPriceARS = 0;
let prevBTCPriceUSD = 0, prevSOLPriceUSD = 0, prevBNBPriceUSD = 0, prevNEXOPriceUSD = 0;
let priceLastUpdateDate = '';

async function updateBTCPrice() {
    try {
        const today = new Date().toISOString().split('T')[0];

        // Si es un nuevo día, guarda los precios anteriores
        if (priceLastUpdateDate !== today) {
            prevBTCPriceUSD = currentBTCPriceUSD;
            prevSOLPriceUSD = currentSOLPriceUSD;
            prevBNBPriceUSD = currentBNBPriceUSD;
            prevNEXOPriceUSD = currentNEXOPriceUSD;
            priceLastUpdateDate = today;
        }

        const res = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,solana,binancecoin,nexo&vs_currencies=usd,ars');
        const data = await res.json();
        currentBTCPriceUSD = data.bitcoin?.usd || 0;
        currentBTCPriceARS = data.bitcoin?.ars || 0;
        currentSOLPriceUSD = data.solana?.usd || 0;
        currentSOLPriceARS = data.solana?.ars || 0;
        currentBNBPriceUSD = data.binancecoin?.usd || 0;
        currentBNBPriceARS = data.binancecoin?.ars || 0;
        currentNEXOPriceUSD = data.nexo?.usd || 0;
        currentNEXOPriceARS = data.nexo?.ars || 0;
        if (currentBTCPriceUSD > 0) cedearUSDExchange = currentBTCPriceARS / currentBTCPriceUSD;

        const btcPriceUSDElem = document.getElementById('btcPriceUSD');
        const btcPriceARSElem = document.getElementById('btcPriceARS');
        const totalBTCelem = document.getElementById('totalBTC');
        const btcValueUSDelem = document.getElementById('btcValueUSD');
        const btcValueARSelem = document.getElementById('btcValueARS');
        if (btcPriceUSDElem) btcPriceUSDElem.innerHTML = `<div>$${currentBTCPriceUSD.toLocaleString()}</div>${formatPriceVariation(currentBTCPriceUSD, prevBTCPriceUSD)}`;
        if (btcPriceARSElem) btcPriceARSElem.innerHTML = `$${currentBTCPriceARS.toLocaleString()}`;
        if (totalBTCelem) totalBTCelem.innerHTML = btcHoldings.toFixed(8);
        if (btcValueUSDelem) btcValueUSDelem.innerHTML = formatCurrencyUSD(btcHoldings * currentBTCPriceUSD);
        if (btcValueARSelem) btcValueARSelem.innerHTML = formatCurrency(btcHoldings * currentBTCPriceARS);

        const solPriceUSDElem = document.getElementById('solPriceUSD');
        const solPriceARSElem = document.getElementById('solPriceARS');
        const totalSOLelem = document.getElementById('totalSOL');
        const solValueUSDelem = document.getElementById('solValueUSD');
        const solValueARSelem = document.getElementById('solValueARS');
        if (solPriceUSDElem) solPriceUSDElem.innerHTML = `<div>$${currentSOLPriceUSD.toLocaleString()}</div>${formatPriceVariation(currentSOLPriceUSD, prevSOLPriceUSD)}`;
        if (solPriceARSElem) solPriceARSElem.innerHTML = `$${currentSOLPriceARS.toLocaleString()}`;
        if (totalSOLelem) totalSOLelem.innerHTML = solHoldings.toFixed(8);
        if (solValueUSDelem) solValueUSDelem.innerHTML = formatCurrencyUSD(solHoldings * currentSOLPriceUSD);
        if (solValueARSelem) solValueARSelem.innerHTML = formatCurrency(solHoldings * currentSOLPriceARS);

        const bnbPriceUSDElem = document.getElementById('bnbPriceUSD');
        const bnbPriceARSElem = document.getElementById('bnbPriceARS');
        const totalBNBelem = document.getElementById('totalBNB');
        const bnbValueUSDelem = document.getElementById('bnbValueUSD');
        const bnbValueARSelem = document.getElementById('bnbValueARS');
        if (bnbPriceUSDElem) bnbPriceUSDElem.innerHTML = `<div>$${currentBNBPriceUSD.toLocaleString()}</div>${formatPriceVariation(currentBNBPriceUSD, prevBNBPriceUSD)}`;
        if (bnbPriceARSElem) bnbPriceARSElem.innerHTML = `$${currentBNBPriceARS.toLocaleString()}`;
        if (totalBNBelem) totalBNBelem.innerHTML = bnbHoldings.toFixed(8);
        if (bnbValueUSDelem) bnbValueUSDelem.innerHTML = formatCurrencyUSD(bnbHoldings * currentBNBPriceUSD);
        if (bnbValueARSelem) bnbValueARSelem.innerHTML = formatCurrency(bnbHoldings * currentBNBPriceARS);

        const nexoPriceUSDElem = document.getElementById('nexoPriceUSD');
        const nexoPriceARSElem = document.getElementById('nexoPriceARS');
        const totalNEXOelem = document.getElementById('totalNEXO');
        const nexoValueUSDelem = document.getElementById('nexoValueUSD');
        const nexoValueARSelem = document.getElementById('nexoValueARS');
        if (nexoPriceUSDElem) nexoPriceUSDElem.innerHTML = `<div>$${currentNEXOPriceUSD.toLocaleString()}</div>${formatPriceVariation(currentNEXOPriceUSD, prevNEXOPriceUSD)}`;
        if (nexoPriceARSElem) nexoPriceARSElem.innerHTML = `$${currentNEXOPriceARS.toLocaleString()}`;
        if (totalNEXOelem) totalNEXOelem.innerHTML = nexoHoldings.toFixed(8);
        if (nexoValueUSDelem) nexoValueUSDelem.innerHTML = formatCurrencyUSD(nexoHoldings * currentNEXOPriceUSD);
        if (nexoValueARSelem) nexoValueARSelem.innerHTML = formatCurrency(nexoHoldings * currentNEXOPriceARS);

        renderCapitalView();
    } catch(e) { console.error('Error actualizando precios crypto:', e); }
}

async function updateCedearPrices() {
    try {
        const res = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd,ars');
        const data = await res.json();
        cedearUSDExchange = data.bitcoin.ars / data.bitcoin.usd;
    } catch (e) {
        console.error("Error obteniendo tasa USD/ARS:", e);
    }

    const cedearTickers = defaultCedears;

    for (const ticker of cedearTickers) {
        try {
            const url = `https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol=${ticker}&apikey=ALPHA_KEY_PLACEHOLDER`;
            const response = await fetch(url);
            const result = await response.json();

            if (result['Global Quote'] && result['Global Quote']['05. price']) {
                const priceUSD = parseFloat(result['Global Quote']['05. price']);
                if (!isNaN(priceUSD) && priceUSD > 0) {
                    cedearPrices[ticker] = priceUSD;
                }
            }
        } catch (e) {
            console.error(`Error obteniendo precio de ${ticker}:`, e);
        }
    }

    saveToLocalStorage();
    renderCapitalView();
}

// ========== DOLAR MEP ==========
async function updateDolarMEP() {
    try {
        const res = await fetch('https://api.bluelytics.com.ar/v2/latest');
        const data = await res.json();
        dolarMEP = data.oficial.value_sell;
        dolarBlueCompra = data.blue?.value_buy || 0;
        dolarBlueVenta = data.blue?.value_sell || 0;
        console.log('Dólar MEP:', dolarMEP, 'Blue Compra:', dolarBlueCompra, 'Blue Venta:', dolarBlueVenta);
        renderDashboardDolar();
    } catch(e) {
        console.warn('No se pudo obtener dólar, usando fallback:', dolarMEP);
    }
}

function renderDashboardDolar() {
    const compraElem = document.getElementById('dolarBlueCompra');
    const ventaElem = document.getElementById('dolarBlueVenta');
    if (compraElem) compraElem.innerText = `$${dolarBlueCompra.toFixed(2)}`;
    if (ventaElem) ventaElem.innerText = `$${dolarBlueVenta.toFixed(2)}`;

    const mepPriceElem = document.getElementById('usdMEPPrice');
    const bluePriceElem = document.getElementById('usdBluePrice');
    if (mepPriceElem) mepPriceElem.innerText = `$${dolarMEP.toFixed(2)}`;
    if (bluePriceElem) bluePriceElem.innerText = `$${dolarBlueVenta.toFixed(2)}`;

    const totalUSDHoldingsElem = document.getElementById('totalUSDHoldings');
    const usdValueUSDElem = document.getElementById('usdValueUSD');
    const usdValueARSElem = document.getElementById('usdValueARS');
    if (totalUSDHoldingsElem) totalUSDHoldingsElem.innerText = usdHoldings.toFixed(2);
    if (usdValueUSDElem) usdValueUSDElem.innerText = formatCurrencyUSD(usdHoldings);
    if (usdValueARSElem) usdValueARSElem.innerText = formatCurrency(usdHoldings * dolarMEP);
}

// ========== PRECIO CEDEAR via Alpha Vantage ==========
async function fetchCedearPrice(ticker) {
    try {
        const url = `https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol=${ticker}&apikey=${ALPHA_VANTAGE_KEY}`;
        const res = await fetch(url);
        const data = await res.json();
        const price = parseFloat(data['Global Quote']?.['05. price']);
        if (!isNaN(price) && price > 0) {
            cedearPrices[ticker] = price;
            saveToLocalStorage();
            return price;
        }
        return cedearPrices[ticker] || 0;
    } catch(e) {
        console.error(`Error obteniendo precio de ${ticker}:`, e);
        return cedearPrices[ticker] || 0;
    }
}

// Precio CEDEAR en ARS = (precio USD / ratio) * dolarMEP
function getCedearPriceARS(ticker) {
    const priceUSD = cedearPrices[ticker] || 0;
    const ratio = BYMA_RATIOS[ticker] || 1;
    return (priceUSD / ratio) * dolarMEP;
}

function formatCurrencyUSD(value) {
    return 'USD ' + new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
}

function addUSD(amount) {
    if (amount <= 0) { showToast("Cantidad inválida", "error"); return; }
    usdHoldings += amount;
    const newMove = {
        id: 'usd-' + Date.now(),
        amount: amount,
        type: 'compra',
        date: new Date().toISOString(),
        priceUSD: 1,
        priceARS: dolarMEP,
        note: '',
        imageUrl: ''
    };
    usdHistory.push(newMove);
    saveToLocalStorage();
    syncToCloud();
    renderCapitalView();
    renderUSDHistory();
    renderDashboardDolar();
    showToast(`${amount} USD agregado`, "success");
}

function removeUSD(amount) {
    if (amount <= 0) { showToast("Cantidad inválida", "error"); return; }
    usdHoldings -= amount;
    const newMove = {
        id: 'usd-' + Date.now(),
        amount: amount,
        type: 'venta',
        date: new Date().toISOString(),
        priceUSD: 1,
        priceARS: dolarMEP,
        note: '',
        imageUrl: ''
    };
    usdHistory.push(newMove);
    saveToLocalStorage();
    syncToCloud();
    renderCapitalView();
    renderUSDHistory();
    renderDashboardDolar();
    showToast(`${amount} USD restado`, "success");
}

function addBTC(amount) {
    if (amount <= 0) { showToast("Cantidad inválida", "error"); return; }
    btcHoldings += amount;
    const newMove = {
        id: 'btc-' + Date.now(),
        amount: amount,
        type: 'compra',
        date: new Date().toISOString(),
        priceUSD: currentBTCPriceUSD,
        priceARS: currentBTCPriceARS,
        note: '',
        imageUrl: ''
    };
    btcHistory.push(newMove);
    saveToLocalStorage();
    syncToCloud();
    updateBTCPrice();
    renderBTCHistory();
    showToast(`${amount} BTC agregado`, "success");
}

function addSOL(amount) {
    if (amount <= 0) { showToast("Cantidad inválida", "error"); return; }
    solHoldings += amount;
    const newMove = {
        id: 'sol-' + Date.now(),
        amount: amount,
        type: 'compra',
        date: new Date().toISOString(),
        priceUSD: currentSOLPriceUSD,
        priceARS: currentSOLPriceARS,
        note: '',
        imageUrl: ''
    };
    solHistory.push(newMove);
    saveToLocalStorage();
    syncToCloud();
    updateBTCPrice();
    renderSOLHistory();
    showToast(`${amount} SOL agregado`, "success");
}

function addBNB(amount) {
    if (amount <= 0) { showToast("Cantidad inválida", "error"); return; }
    bnbHoldings += amount;
    const newMove = {
        id: 'bnb-' + Date.now(),
        amount: amount,
        type: 'compra',
        date: new Date().toISOString(),
        priceUSD: currentBNBPriceUSD,
        priceARS: currentBNBPriceARS,
        note: '',
        imageUrl: ''
    };
    bnbHistory.push(newMove);
    saveToLocalStorage();
    syncToCloud();
    updateBTCPrice();
    renderBNBHistory();
    showToast(`${amount} BNB agregado`, "success");
}

function addNEXO(amount) {
    if (amount <= 0) { showToast("Cantidad inválida", "error"); return; }
    nexoHoldings += amount;
    const newMove = {
        id: 'nexo-' + Date.now(),
        amount: amount,
        type: 'compra',
        date: new Date().toISOString(),
        priceUSD: currentNEXOPriceUSD,
        priceARS: currentNEXOPriceARS,
        note: '',
        imageUrl: ''
    };
    nexoHistory.push(newMove);
    saveToLocalStorage();
    syncToCloud();
    updateBTCPrice();
    renderNEXOHistory();
    showToast(`${amount} NEXO agregado`, "success");
}

function removeBTC(amount) {
    if (amount <= 0) { showToast("Cantidad inválida", "error"); return; }
    if (btcHoldings < amount) { showToast("No tienes suficientes BTC", "error"); return; }
    btcHoldings -= amount;
    const newMove = {
        id: 'btc-' + Date.now(),
        amount: amount,
        type: 'venta',
        date: new Date().toISOString(),
        priceUSD: currentBTCPriceUSD,
        priceARS: currentBTCPriceARS,
        note: '',
        imageUrl: ''
    };
    btcHistory.push(newMove);
    saveToLocalStorage();
    syncToCloud();
    updateBTCPrice();
    renderBTCHistory();
    showToast(`${amount} BTC restado`, "success");
}

function removeSOL(amount) {
    if (amount <= 0) { showToast("Cantidad inválida", "error"); return; }
    if (solHoldings < amount) { showToast("No tienes suficientes SOL", "error"); return; }
    solHoldings -= amount;
    const newMove = {
        id: 'sol-' + Date.now(),
        amount: amount,
        type: 'venta',
        date: new Date().toISOString(),
        priceUSD: currentSOLPriceUSD,
        priceARS: currentSOLPriceARS,
        note: '',
        imageUrl: ''
    };
    solHistory.push(newMove);
    saveToLocalStorage();
    syncToCloud();
    updateBTCPrice();
    renderSOLHistory();
    showToast(`${amount} SOL restado`, "success");
}

function removeBNB(amount) {
    if (amount <= 0) { showToast("Cantidad inválida", "error"); return; }
    if (bnbHoldings < amount) { showToast("No tienes suficientes BNB", "error"); return; }
    bnbHoldings -= amount;
    const newMove = {
        id: 'bnb-' + Date.now(),
        amount: amount,
        type: 'venta',
        date: new Date().toISOString(),
        priceUSD: currentBNBPriceUSD,
        priceARS: currentBNBPriceARS,
        note: '',
        imageUrl: ''
    };
    bnbHistory.push(newMove);
    saveToLocalStorage();
    syncToCloud();
    updateBTCPrice();
    renderBNBHistory();
    showToast(`${amount} BNB restado`, "success");
}

function removeNEXO(amount) {
    if (amount <= 0) { showToast("Cantidad inválida", "error"); return; }
    if (nexoHoldings < amount) { showToast("No tienes suficientes NEXO", "error"); return; }
    nexoHoldings -= amount;
    const newMove = {
        id: 'nexo-' + Date.now(),
        amount: amount,
        type: 'venta',
        date: new Date().toISOString(),
        priceUSD: currentNEXOPriceUSD,
        priceARS: currentNEXOPriceARS,
        note: '',
        imageUrl: ''
    };
    nexoHistory.push(newMove);
    saveToLocalStorage();
    syncToCloud();
    updateBTCPrice();
    renderNEXOHistory();
    showToast(`${amount} NEXO restado`, "success");
}

function updateUsdMovement(id, updatedData) {
    const index = usdHistory.findIndex(m => m.id === id);
    if (index === -1) return;
    const oldMove = usdHistory[index];
    const oldAmount = oldMove.amount;
    const oldType = oldMove.type;
    const newAmount = updatedData.amount;
    const newType = updatedData.type;

    if (oldType === 'compra') usdHoldings -= oldAmount;
    else usdHoldings += oldAmount;

    if (newType === 'compra') usdHoldings += newAmount;
    else usdHoldings -= newAmount;

    usdHistory[index] = { ...oldMove, ...updatedData, amount: parseFloat(newAmount) };
    saveToLocalStorage();
    syncToCloud();
    renderCapitalView();
    renderUSDHistory();
    renderDashboardDolar();
    refreshAllViews();
    showToast('Movimiento USD actualizado', 'success');
}

function deleteUsdMovement(id) {
    const move = usdHistory.find(m => m.id === id);
    if (!move) return;
    if (move.type === 'compra') usdHoldings -= move.amount;
    else usdHoldings += move.amount;
    usdHistory = usdHistory.filter(m => m.id !== id);
    saveToLocalStorage();
    syncToCloud();
    renderCapitalView();
    renderUSDHistory();
    renderDashboardDolar();
    refreshAllViews();
    showToast('Movimiento USD eliminado', 'success');
}

function updateBtcMovement(id, updatedData) {
    const index = btcHistory.findIndex(m => m.id === id);
    if (index === -1) return;
    const oldMove = btcHistory[index];
    const oldAmount = oldMove.amount;
    const oldType = oldMove.type;
    const newAmount = updatedData.amount;
    const newType = updatedData.type;

    if (oldType === 'compra') btcHoldings -= oldAmount;
    else btcHoldings += oldAmount;

    if (newType === 'compra') btcHoldings += newAmount;
    else btcHoldings -= newAmount;

    btcHistory[index] = { ...oldMove, ...updatedData, amount: parseFloat(newAmount) };
    saveToLocalStorage();
    syncToCloud();
    updateBTCPrice();
    renderBTCHistory();
    refreshAllViews();
    showToast('Movimiento BTC actualizado', 'success');
}

function updateSolMovement(id, updatedData) {
    const index = solHistory.findIndex(m => m.id === id);
    if (index === -1) return;
    const oldMove = solHistory[index];
    const oldAmount = oldMove.amount;
    const oldType = oldMove.type;
    const newAmount = updatedData.amount;
    const newType = updatedData.type;

    if (oldType === 'compra') solHoldings -= oldAmount;
    else solHoldings += oldAmount;

    if (newType === 'compra') solHoldings += newAmount;
    else solHoldings -= newAmount;

    solHistory[index] = { ...oldMove, ...updatedData, amount: parseFloat(newAmount) };
    saveToLocalStorage();
    syncToCloud();
    updateBTCPrice();
    renderSOLHistory();
    refreshAllViews();
    showToast('Movimiento SOL actualizado', 'success');
}

function updateBnbMovement(id, updatedData) {
    const index = bnbHistory.findIndex(m => m.id === id);
    if (index === -1) return;
    const oldMove = bnbHistory[index];
    const oldAmount = oldMove.amount;
    const oldType = oldMove.type;
    const newAmount = updatedData.amount;
    const newType = updatedData.type;

    if (oldType === 'compra') bnbHoldings -= oldAmount;
    else bnbHoldings += oldAmount;

    if (newType === 'compra') bnbHoldings += newAmount;
    else bnbHoldings -= newAmount;

    bnbHistory[index] = { ...oldMove, ...updatedData, amount: parseFloat(newAmount) };
    saveToLocalStorage();
    syncToCloud();
    updateBTCPrice();
    renderBNBHistory();
    refreshAllViews();
    showToast('Movimiento BNB actualizado', 'success');
}

function updateNexoMovement(id, updatedData) {
    const index = nexoHistory.findIndex(m => m.id === id);
    if (index === -1) return;
    const oldMove = nexoHistory[index];
    const oldAmount = oldMove.amount;
    const oldType = oldMove.type;
    const newAmount = updatedData.amount;
    const newType = updatedData.type;

    if (oldType === 'compra') nexoHoldings -= oldAmount;
    else nexoHoldings += oldAmount;

    if (newType === 'compra') nexoHoldings += newAmount;
    else nexoHoldings -= newAmount;

    nexoHistory[index] = { ...oldMove, ...updatedData, amount: parseFloat(newAmount) };
    saveToLocalStorage();
    syncToCloud();
    updateBTCPrice();
    renderNEXOHistory();
    refreshAllViews();
    showToast('Movimiento NEXO actualizado', 'success');
}

function deleteBtcMovement(id) {
    const move = btcHistory.find(m => m.id === id);
    if (!move) return;
    if (move.type === 'compra') btcHoldings -= move.amount;
    else btcHoldings += move.amount;
    btcHistory = btcHistory.filter(m => m.id !== id);
    saveToLocalStorage();
    syncToCloud();
    updateBTCPrice();
    renderBTCHistory();
    refreshAllViews();
    showToast('Movimiento BTC eliminado', 'success');
}

function deleteSolMovement(id) {
    const move = solHistory.find(m => m.id === id);
    if (!move) return;
    if (move.type === 'compra') solHoldings -= move.amount;
    else solHoldings += move.amount;
    solHistory = solHistory.filter(m => m.id !== id);
    saveToLocalStorage();
    syncToCloud();
    updateBTCPrice();
    renderSOLHistory();
    refreshAllViews();
    showToast('Movimiento SOL eliminado', 'success');
}

function deleteBnbMovement(id) {
    const move = bnbHistory.find(m => m.id === id);
    if (!move) return;
    if (move.type === 'compra') bnbHoldings -= move.amount;
    else bnbHoldings += move.amount;
    bnbHistory = bnbHistory.filter(m => m.id !== id);
    saveToLocalStorage();
    syncToCloud();
    updateBTCPrice();
    renderBNBHistory();
    refreshAllViews();
    showToast('Movimiento BNB eliminado', 'success');
}

function deleteNexoMovement(id) {
    const move = nexoHistory.find(m => m.id === id);
    if (!move) return;
    if (move.type === 'compra') nexoHoldings -= move.amount;
    else nexoHoldings += move.amount;
    nexoHistory = nexoHistory.filter(m => m.id !== id);
    saveToLocalStorage();
    syncToCloud();
    updateBTCPrice();
    renderNEXOHistory();
    refreshAllViews();
    showToast('Movimiento NEXO eliminado', 'success');
}

// ========== CRUD CEDEARS ==========
function addOrUpdateCedear(ticker, broker, amount, type) {
    if (amount < 0) { showToast("Cantidad inválida", "error"); return; }
    const key = cedearKey(ticker, broker);
    if (amount === 0) {
        delete cedearHoldings[key];
        delete cedearMeta[key];
    } else {
        cedearHoldings[key] = parseFloat(amount);
        cedearMeta[key] = { broker: broker || '', type: type || 'cedear' };
    }
    saveToLocalStorage();
    syncToCloud();
    renderCapitalView();
    showToast(`${ticker} actualizado`, "success");
}

function renderBTCHistory() {
    const container = document.getElementById('btcHistoryList');
    if (!container) return;
    if (!Array.isArray(btcHistory) || btcHistory.length === 0) {
        container.innerHTML = '<div class="empty-state">Sin movimientos de BTC</div>';
        return;
    }
    const sorted = [...btcHistory].sort((a,b) => new Date(a.date) - new Date(b.date));
    let runningBalance = 0;
    const items = [];
    for (const move of sorted) {
        if (move.type === 'compra') runningBalance += move.amount;
        else runningBalance -= move.amount;
        items.push({ ...move, runningBalance });
    }
    items.reverse();
    container.innerHTML = items.map(m => {
        const moveUSD = m.amount * (m.priceUSD || 0);
        const moveARS = m.amount * (m.priceARS || 0);
        const balUSD  = m.runningBalance * (m.priceUSD || 0);
        const balARS  = m.runningBalance * (m.priceARS || 0);
        const sign    = m.type === 'compra' ? '+' : '-';
        const amtColor = m.type === 'compra' ? '#10b981' : '#ef4444';
        return `
        <div class="transaction-item" style="flex-wrap:wrap; gap:6px; align-items:center;">
            <div class="transaction-info" style="flex:1; min-width:160px;">
                <div class="transaction-icon ${m.type === 'compra' ? 'ingreso' : 'gasto'}">
                    ${m.imageUrl ? `<img src="${m.imageUrl}" style="width:40px;height:40px;object-fit:cover;border-radius:12px;">` : `<i class="fas ${m.type === 'compra' ? 'fa-arrow-down' : 'fa-arrow-up'}"></i>`}
                </div>
                <div class="transaction-details">
                    <div class="transaction-description">${m.type === 'compra' ? 'Compra de BTC' : 'Venta de BTC'}${m.note ? `: ${escapeHtml(m.note)}` : ''}</div>
                    <div class="transaction-meta">${formatDate(m.date)}</div>
                </div>
            </div>
            <div style="display:flex; align-items:stretch; flex-shrink:0; gap:0;">
                <div style="text-align:right; padding:0 12px; border-right:1px solid #e2e8f0; min-width:115px;">
                    <div style="font-size:0.67rem; color:#94a3b8; text-transform:uppercase; letter-spacing:.05em;">Movimiento</div>
                    <div style="font-weight:700; font-size:0.88rem; color:${amtColor};">${sign} ${m.amount.toFixed(8)} BTC</div>
                    <div style="font-size:0.75rem; color:#475569;">${formatCurrencyUSD(moveUSD)}</div>
                    <div style="font-size:0.75rem; color:#475569;">${formatCurrency(moveARS)}</div>
                </div>
                <div style="text-align:right; padding:0 12px; min-width:130px;">
                    <div style="font-size:0.67rem; color:#94a3b8; text-transform:uppercase; letter-spacing:.05em;">Saldo</div>
                    <div style="font-weight:600; font-size:0.88rem;">${m.runningBalance.toFixed(8)} BTC</div>
                    <div style="font-size:0.75rem; color:#475569;">${formatCurrencyUSD(balUSD)}</div>
                    <div style="font-size:0.75rem; color:#475569;">${formatCurrency(balARS)}</div>
                </div>
            </div>
            <div class="transaction-actions">
                <button class="btn-edit" onclick="editBtcMovement('${m.id}')" ><i class="fas fa-pencil-alt"></i></button>
                <button class="btn-delete" onclick="deleteBtcMovementHandler('${m.id}')" ><i class="fas fa-trash-alt"></i></button>
            </div>
        </div>
    `;
    }).join('');
}

function renderSOLHistory() {
    const container = document.getElementById('solHistoryList');
    if (!container) return;
    if (!Array.isArray(solHistory) || solHistory.length === 0) {
        container.innerHTML = '<div class="empty-state">Sin movimientos de SOL</div>';
        return;
    }
    const sorted = [...solHistory].sort((a,b) => new Date(a.date) - new Date(b.date));
    let runningBalance = 0;
    const items = [];
    for (const move of sorted) {
        if (move.type === 'compra') runningBalance += move.amount;
        else runningBalance -= move.amount;
        items.push({ ...move, runningBalance });
    }
    items.reverse();
    container.innerHTML = items.map(m => {
        const moveUSD = m.amount * (m.priceUSD || 0);
        const moveARS = m.amount * (m.priceARS || 0);
        const balUSD  = m.runningBalance * (m.priceUSD || 0);
        const balARS  = m.runningBalance * (m.priceARS || 0);
        const sign    = m.type === 'compra' ? '+' : '-';
        const amtColor = m.type === 'compra' ? '#10b981' : '#ef4444';
        return `
        <div class="transaction-item" style="flex-wrap:wrap; gap:6px; align-items:center;">
            <div class="transaction-info" style="flex:1; min-width:160px;">
                <div class="transaction-icon ${m.type === 'compra' ? 'ingreso' : 'gasto'}">
                    ${m.imageUrl ? `<img src="${m.imageUrl}" style="width:40px;height:40px;object-fit:cover;border-radius:12px;">` : `<i class="fas ${m.type === 'compra' ? 'fa-arrow-down' : 'fa-arrow-up'}"></i>`}
                </div>
                <div class="transaction-details">
                    <div class="transaction-description">${m.type === 'compra' ? 'Compra de SOL' : 'Venta de SOL'}${m.note ? `: ${escapeHtml(m.note)}` : ''}</div>
                    <div class="transaction-meta">${formatDate(m.date)}</div>
                </div>
            </div>
            <div style="display:flex; align-items:stretch; flex-shrink:0; gap:0;">
                <div style="text-align:right; padding:0 12px; border-right:1px solid #e2e8f0; min-width:115px;">
                    <div style="font-size:0.67rem; color:#94a3b8; text-transform:uppercase; letter-spacing:.05em;">Movimiento</div>
                    <div style="font-weight:700; font-size:0.88rem; color:${amtColor};">${sign} ${m.amount.toFixed(8)} SOL</div>
                    <div style="font-size:0.75rem; color:#475569;">${formatCurrencyUSD(moveUSD)}</div>
                    <div style="font-size:0.75rem; color:#475569;">${formatCurrency(moveARS)}</div>
                </div>
                <div style="text-align:right; padding:0 12px; min-width:130px;">
                    <div style="font-size:0.67rem; color:#94a3b8; text-transform:uppercase; letter-spacing:.05em;">Saldo</div>
                    <div style="font-weight:600; font-size:0.88rem;">${m.runningBalance.toFixed(8)} SOL</div>
                    <div style="font-size:0.75rem; color:#475569;">${formatCurrencyUSD(balUSD)}</div>
                    <div style="font-size:0.75rem; color:#475569;">${formatCurrency(balARS)}</div>
                </div>
            </div>
            <div class="transaction-actions">
                <button class="btn-edit" onclick="editSolMovement('${m.id}')" ><i class="fas fa-pencil-alt"></i></button>
                <button class="btn-delete" onclick="deleteSolMovementHandler('${m.id}')" ><i class="fas fa-trash-alt"></i></button>
            </div>
        </div>
    `;
    }).join('');
}

function renderBNBHistory() {
    const container = document.getElementById('bnbHistoryList');
    if (!container) return;
    if (!Array.isArray(bnbHistory) || bnbHistory.length === 0) {
        container.innerHTML = '<div class="empty-state">Sin movimientos de BNB</div>';
        return;
    }
    const sorted = [...bnbHistory].sort((a,b) => new Date(a.date) - new Date(b.date));
    let runningBalance = 0;
    const items = [];
    for (const move of sorted) {
        if (move.type === 'compra') runningBalance += move.amount;
        else runningBalance -= move.amount;
        items.push({ ...move, runningBalance });
    }
    items.reverse();
    container.innerHTML = items.map(m => {
        const moveUSD = m.amount * (m.priceUSD || 0);
        const moveARS = m.amount * (m.priceARS || 0);
        const balUSD  = m.runningBalance * (m.priceUSD || 0);
        const balARS  = m.runningBalance * (m.priceARS || 0);
        const sign    = m.type === 'compra' ? '+' : '-';
        const amtColor = m.type === 'compra' ? '#10b981' : '#ef4444';
        return `
        <div class="transaction-item" style="flex-wrap:wrap; gap:6px; align-items:center;">
            <div class="transaction-info" style="flex:1; min-width:160px;">
                <div class="transaction-icon ${m.type === 'compra' ? 'ingreso' : 'gasto'}">
                    ${m.imageUrl ? `<img src="${m.imageUrl}" style="width:40px;height:40px;object-fit:cover;border-radius:12px;">` : `<i class="fas ${m.type === 'compra' ? 'fa-arrow-down' : 'fa-arrow-up'}"></i>`}
                </div>
                <div class="transaction-details">
                    <div class="transaction-description">${m.type === 'compra' ? 'Compra de BNB' : 'Venta de BNB'}${m.note ? `: ${escapeHtml(m.note)}` : ''}</div>
                    <div class="transaction-meta">${formatDate(m.date)}</div>
                </div>
            </div>
            <div style="display:flex; align-items:stretch; flex-shrink:0; gap:0;">
                <div style="text-align:right; padding:0 12px; border-right:1px solid #e2e8f0; min-width:115px;">
                    <div style="font-size:0.67rem; color:#94a3b8; text-transform:uppercase; letter-spacing:.05em;">Movimiento</div>
                    <div style="font-weight:700; font-size:0.88rem; color:${amtColor};">${sign} ${m.amount.toFixed(8)} BNB</div>
                    <div style="font-size:0.75rem; color:#475569;">${formatCurrencyUSD(moveUSD)}</div>
                    <div style="font-size:0.75rem; color:#475569;">${formatCurrency(moveARS)}</div>
                </div>
                <div style="text-align:right; padding:0 12px; min-width:130px;">
                    <div style="font-size:0.67rem; color:#94a3b8; text-transform:uppercase; letter-spacing:.05em;">Saldo</div>
                    <div style="font-weight:600; font-size:0.88rem;">${m.runningBalance.toFixed(8)} BNB</div>
                    <div style="font-size:0.75rem; color:#475569;">${formatCurrencyUSD(balUSD)}</div>
                    <div style="font-size:0.75rem; color:#475569;">${formatCurrency(balARS)}</div>
                </div>
            </div>
            <div class="transaction-actions">
                <button class="btn-edit" onclick="editBnbMovement('${m.id}')" ><i class="fas fa-pencil-alt"></i></button>
                <button class="btn-delete" onclick="deleteBnbMovementHandler('${m.id}')" ><i class="fas fa-trash-alt"></i></button>
            </div>
        </div>
    `;
    }).join('');
}

function renderUSDHistory() {
    const container = document.getElementById('usdHistoryList');
    if (!container) return;
    if (!Array.isArray(usdHistory) || usdHistory.length === 0) {
        container.innerHTML = '<div class="empty-state">Sin movimientos de USD</div>';
        return;
    }
    const sorted = [...usdHistory].sort((a,b) => new Date(a.date) - new Date(b.date));
    let runningBalance = 0;
    const items = [];
    for (const move of sorted) {
        if (move.type === 'compra') runningBalance += move.amount;
        else runningBalance -= move.amount;
        items.push({ ...move, runningBalance });
    }
    items.reverse();
    container.innerHTML = items.map(m => {
        const moveUSD = m.amount;
        const moveARS = m.amount * (m.priceARS || dolarMEP);
        const balUSD  = m.runningBalance;
        const balARS  = m.runningBalance * (m.priceARS || dolarMEP);
        const sign    = m.type === 'compra' ? '+' : '-';
        const amtColor = m.type === 'compra' ? '#10b981' : '#ef4444';
        return `
        <div class="transaction-item" style="flex-wrap:wrap; gap:6px; align-items:center;">
            <div class="transaction-info" style="flex:1; min-width:160px;">
                <div class="transaction-icon ${m.type === 'compra' ? 'ingreso' : 'gasto'}">
                    ${m.imageUrl ? `<img src="${m.imageUrl}" style="width:40px;height:40px;object-fit:cover;border-radius:12px;">` : `<i class="fas ${m.type === 'compra' ? 'fa-arrow-down' : 'fa-arrow-up'}"></i>`}
                </div>
                <div class="transaction-details">
                    <div class="transaction-description">${m.type === 'compra' ? 'Ingreso de USD' : 'Egreso de USD'}${m.note ? `: ${escapeHtml(m.note)}` : ''}</div>
                    <div class="transaction-meta">${formatDate(m.date)}</div>
                </div>
            </div>
            <div style="display:flex; align-items:stretch; flex-shrink:0; gap:0;">
                <div style="text-align:right; padding:0 12px; border-right:1px solid #e2e8f0; min-width:115px;">
                    <div style="font-size:0.67rem; color:#94a3b8; text-transform:uppercase; letter-spacing:.05em;">Movimiento</div>
                    <div style="font-weight:700; font-size:0.88rem; color:${amtColor};">${sign} ${m.amount.toFixed(2)} USD</div>
                    <div style="font-size:0.75rem; color:#475569;">${formatCurrency(moveARS)}</div>
                </div>
                <div style="text-align:right; padding:0 12px; min-width:130px;">
                    <div style="font-size:0.67rem; color:#94a3b8; text-transform:uppercase; letter-spacing:.05em;">Saldo</div>
                    <div style="font-weight:600; font-size:0.88rem;">${m.runningBalance.toFixed(2)} USD</div>
                    <div style="font-size:0.75rem; color:#475569;">${formatCurrency(balARS)}</div>
                </div>
            </div>
            <div class="transaction-actions">
                <button class="btn-edit" onclick="editUsdMovement('${m.id}')" ><i class="fas fa-pencil-alt"></i></button>
                <button class="btn-delete" onclick="deleteUsdMovementHandler('${m.id}')" ><i class="fas fa-trash-alt"></i></button>
            </div>
        </div>
    `;
    }).join('');
}

function renderNEXOHistory() {
    const container = document.getElementById('nexoHistoryList');
    if (!container) return;
    if (!Array.isArray(nexoHistory) || nexoHistory.length === 0) {
        container.innerHTML = '<div class="empty-state">Sin movimientos de NEXO</div>';
        return;
    }
    const sorted = [...nexoHistory].sort((a,b) => new Date(a.date) - new Date(b.date));
    let runningBalance = 0;
    const items = [];
    for (const move of sorted) {
        if (move.type === 'compra') runningBalance += move.amount;
        else runningBalance -= move.amount;
        items.push({ ...move, runningBalance });
    }
    items.reverse();
    container.innerHTML = items.map(m => {
        const moveUSD = m.amount * (m.priceUSD || 0);
        const moveARS = m.amount * (m.priceARS || 0);
        const balUSD  = m.runningBalance * (m.priceUSD || 0);
        const balARS  = m.runningBalance * (m.priceARS || 0);
        const sign    = m.type === 'compra' ? '+' : '-';
        const amtColor = m.type === 'compra' ? '#10b981' : '#ef4444';
        return `
        <div class="transaction-item" style="flex-wrap:wrap; gap:6px; align-items:center;">
            <div class="transaction-info" style="flex:1; min-width:160px;">
                <div class="transaction-icon ${m.type === 'compra' ? 'ingreso' : 'gasto'}">
                    ${m.imageUrl ? `<img src="${m.imageUrl}" style="width:40px;height:40px;object-fit:cover;border-radius:12px;">` : `<i class="fas ${m.type === 'compra' ? 'fa-arrow-down' : 'fa-arrow-up'}"></i>`}
                </div>
                <div class="transaction-details">
                    <div class="transaction-description">${m.type === 'compra' ? 'Compra de NEXO' : 'Venta de NEXO'}${m.note ? `: ${escapeHtml(m.note)}` : ''}</div>
                    <div class="transaction-meta">${formatDate(m.date)}</div>
                </div>
            </div>
            <div style="display:flex; align-items:stretch; flex-shrink:0; gap:0;">
                <div style="text-align:right; padding:0 12px; border-right:1px solid #e2e8f0; min-width:115px;">
                    <div style="font-size:0.67rem; color:#94a3b8; text-transform:uppercase; letter-spacing:.05em;">Movimiento</div>
                    <div style="font-weight:700; font-size:0.88rem; color:${amtColor};">${sign} ${m.amount.toFixed(8)} NEXO</div>
                    <div style="font-size:0.75rem; color:#475569;">${formatCurrencyUSD(moveUSD)}</div>
                    <div style="font-size:0.75rem; color:#475569;">${formatCurrency(moveARS)}</div>
                </div>
                <div style="text-align:right; padding:0 12px; min-width:130px;">
                    <div style="font-size:0.67rem; color:#94a3b8; text-transform:uppercase; letter-spacing:.05em;">Saldo</div>
                    <div style="font-weight:600; font-size:0.88rem;">${m.runningBalance.toFixed(8)} NEXO</div>
                    <div style="font-size:0.75rem; color:#475569;">${formatCurrencyUSD(balUSD)}</div>
                    <div style="font-size:0.75rem; color:#475569;">${formatCurrency(balARS)}</div>
                </div>
            </div>
            <div class="transaction-actions">
                <button class="btn-edit" onclick="editNexoMovement('${m.id}')" ><i class="fas fa-pencil-alt"></i></button>
                <button class="btn-delete" onclick="deleteNexoMovementHandler('${m.id}')" ><i class="fas fa-trash-alt"></i></button>
            </div>
        </div>
    `;
    }).join('');
}

window.editUsdMovement = (id) => {
    const move = usdHistory.find(m => m.id === id);
    if (!move) return;
    document.getElementById('editUsdId').value = move.id;
    document.getElementById('editUsdAmount').value = move.amount;
    document.getElementById('editUsdType').value = move.type;
    document.getElementById('editUsdNote').value = move.note || '';
    document.getElementById('editUsdImageUrl').value = move.imageUrl || '';
    openModal('editUsdModal');
};

window.deleteUsdMovementHandler = (id) => {
    if (confirm('¿Eliminar este movimiento USD?')) deleteUsdMovement(id);
};

window.editBtcMovement = (id) => {
    const move = btcHistory.find(m => m.id === id);
    if (!move) return;
    document.getElementById('editBtcId').value = move.id;
    document.getElementById('editBtcAmount').value = move.amount;
    document.getElementById('editBtcType').value = move.type;
    document.getElementById('editBtcNote').value = move.note || '';
    document.getElementById('editBtcImageUrl').value = move.imageUrl || '';
    openModal('editBtcModal');
};

window.deleteBtcMovementHandler = (id) => {
    if (confirm('¿Eliminar este movimiento BTC?')) deleteBtcMovement(id);
};

window.editSolMovement = (id) => {
    const move = solHistory.find(m => m.id === id);
    if (!move) return;
    document.getElementById('editSolId').value = move.id;
    document.getElementById('editSolAmount').value = move.amount;
    document.getElementById('editSolType').value = move.type;
    document.getElementById('editSolNote').value = move.note || '';
    document.getElementById('editSolImageUrl').value = move.imageUrl || '';
    openModal('editSolModal');
};

window.deleteSolMovementHandler = (id) => {
    if (confirm('¿Eliminar este movimiento SOL?')) deleteSolMovement(id);
};

window.editBnbMovement = (id) => {
    const move = bnbHistory.find(m => m.id === id);
    if (!move) return;
    document.getElementById('editBnbId').value = move.id;
    document.getElementById('editBnbAmount').value = move.amount;
    document.getElementById('editBnbType').value = move.type;
    document.getElementById('editBnbNote').value = move.note || '';
    document.getElementById('editBnbImageUrl').value = move.imageUrl || '';
    openModal('editBnbModal');
};

window.deleteBnbMovementHandler = (id) => {
    if (confirm('¿Eliminar este movimiento BNB?')) deleteBnbMovement(id);
};

window.editNexoMovement = (id) => {
    const move = nexoHistory.find(m => m.id === id);
    if (!move) return;
    document.getElementById('editNexoId').value = move.id;
    document.getElementById('editNexoAmount').value = move.amount;
    document.getElementById('editNexoType').value = move.type;
    document.getElementById('editNexoNote').value = move.note || '';
    document.getElementById('editNexoImageUrl').value = move.imageUrl || '';
    openModal('editNexoModal');
};

window.deleteNexoMovementHandler = (id) => {
    if (confirm('¿Eliminar este movimiento NEXO?')) deleteNexoMovement(id);
};

// ========== GETTERS ==========
function getAccountName(id) { const a = accounts.find(a => a.id === id); return a ? a.name : 'Desconocido'; }
function getCategoryName(id) {
    const c = categories.find(c => c.id === id);
    if (!c) return 'Sin categoría';
    if (c.parentId) {
        const parent = categories.find(p => p.id === c.parentId);
        return parent ? `${parent.name} › ${c.name}` : c.name;
    }
    return c.name;
}
function getCategoryColor(id) { const c = categories.find(c => c.id === id); return c ? c.color : '#94a3b8'; }
function getCategoryImage(id) { const c = categories.find(c => c.id === id); return c ? (c.imageUrl || '') : ''; }

// ========== RENDERIZADO PRINCIPAL ==========
let currentCharts = {};

// ═══ ICONOS PERSONALIZADOS DE CRYPTO ═══════════════════════
function applyAllCryptoIcons() {
    const config = [
        { key: 'SOL',  view: 'solana',  color: '#00ffa3', bg: '#00ffa320', inputId: 'solIconUrl',  previewId: 'solIconPreview',  faClass: 'fa-coins' },
        { key: 'BNB',  view: 'binance', color: '#f3ba2f', bg: '#f3ba2f20', inputId: 'bnbIconUrl',  previewId: 'bnbIconPreview',  faClass: 'fa-coins' },
        { key: 'NEXO', view: 'nexo',    color: '#4a4a8a', bg: '#22222220', inputId: 'nexoIconUrl', previewId: 'nexoIconPreview', faClass: 'fa-coins' },
    ];
    config.forEach(({ key, view, color, bg, inputId, previewId, faClass }) => {
        const url = cryptoIcons[key] || '';

        // 1. Input field value
        const input = document.getElementById(inputId);
        if (input && input.value !== url) input.value = url;

        // 2. Inline preview en la sección de cartera
        const preview = document.getElementById(previewId);
        if (preview) {
            preview.innerHTML = url
                ? `<img src="${url}" style="width:36px;height:36px;object-fit:cover;border-radius:8px;">`
                : `<i class="fas ${faClass}" style="color:${color};font-size:1.2rem;"></i>`;
        }

        // 3. Icono en los price-cards de la vista (primer fa-coins)
        const viewEl = document.getElementById(`${view}View`);
        if (viewEl) {
            const coinsIcon = viewEl.querySelector(`.card-icon .fa-${faClass.replace('fa-','')}`);
            if (coinsIcon) {
                const cardIconDiv = coinsIcon.parentElement;
                let existImg = cardIconDiv.querySelector('.crypto-card-icon-img');
                if (url) {
                    coinsIcon.style.display = 'none';
                    if (!existImg) {
                        existImg = document.createElement('img');
                        existImg.className = 'crypto-card-icon-img';
                        existImg.style.cssText = 'width:32px;height:32px;object-fit:cover;border-radius:8px;';
                        cardIconDiv.appendChild(existImg);
                    }
                    existImg.src = url;
                } else {
                    coinsIcon.style.display = '';
                    if (existImg) existImg.remove();
                }
            }
        }

        // 4. Icono en el menú lateral (submenu crypto)
        const navItem = document.querySelector(`.nav-item[data-view="${view}"]`);
        if (navItem) {
            const faIcon = navItem.querySelector('i:first-child');
            let navImg = navItem.querySelector('.crypto-nav-icon');
            if (url) {
                if (faIcon) faIcon.style.display = 'none';
                if (!navImg) {
                    navImg = document.createElement('img');
                    navImg.className = 'crypto-nav-icon';
                    navImg.style.cssText = 'width:20px;height:20px;object-fit:cover;border-radius:4px;flex-shrink:0;';
                    navItem.insertBefore(navImg, navItem.firstChild);
                }
                navImg.src = url;
            } else {
                if (faIcon) faIcon.style.display = '';
                if (navImg) navImg.remove();
            }
        }
    });
}

function saveCryptoIcon(key) {
    const inputIds = { 'SOL': 'solIconUrl', 'BNB': 'bnbIconUrl', 'NEXO': 'nexoIconUrl' };
    const input = document.getElementById(inputIds[key]);
    if (!input) return;
    const url = input.value.trim();
    if (url) {
        cryptoIcons[key] = url;
    } else {
        delete cryptoIcons[key];
    }
    saveToLocalStorage();
    syncToCloud();
    applyAllCryptoIcons();
    showToast(`Icono de ${key} guardado`, 'success');
}

function refreshAllViews() {
    updateDolarMEP();
    updateBTCPrice();
    updateCedearPrices();
    const totalBalance = accounts.reduce((sum, acc) => sum + acc.balance, 0);
    goals.forEach(g => g.currentAmount = totalBalance);
    saveToLocalStorage();
    syncToCloud();
    renderDashboard();
    renderTransactionsList();
    renderAccountsList();
    renderCategoriesList();
    renderBudgetsList();
    renderGoalsList();
    renderCalendar();
    renderBTCHistory();
    renderSOLHistory();
    renderBNBHistory();
    renderNEXOHistory();
    renderUSDHistory();
    renderCapitalView();
    renderTradeView();
    updateFilters();
    updateBudgetMonthSelector();
    renderExpenseReport();
    renderCategoryDetail(categoryDetailPeriod);
    renderDiscountsSection(discountPeriod);
    renderBudgetPieChart();
    updateExpenseAccountFilter();
    applyAllCryptoIcons();
    updateUndoButtonVisibility();
}

function renderCapitalView() {
    const capitalUSD = usdHoldings;
    const capitalUSDUSD = capitalUSD;
    const capitalUSDARS = capitalUSD * dolarMEP;
    if (document.getElementById('capitalUSD')) document.getElementById('capitalUSD').innerHTML = `${capitalUSD.toFixed(2)} USD`;
    if (document.getElementById('capitalUSDUSD')) document.getElementById('capitalUSDUSD').innerHTML = formatCurrencyUSD(capitalUSDUSD);
    if (document.getElementById('capitalUSDARS')) document.getElementById('capitalUSDARS').innerHTML = formatCurrency(capitalUSDARS);

    const capitalBTC = btcHoldings;
    const capitalBTCUSD = capitalBTC * currentBTCPriceUSD;
    const capitalBTCARS = capitalBTC * currentBTCPriceARS;
    document.getElementById('capitalBTC').innerHTML = `${capitalBTC.toFixed(8)} BTC`;
    document.getElementById('capitalBTCUSD').innerHTML = formatCurrencyUSD(capitalBTCUSD);
    document.getElementById('capitalBTCARS').innerHTML = formatCurrency(capitalBTCARS);

    const capitalSOL = solHoldings;
    const capitalSOLUSD = capitalSOL * (currentSOLPriceUSD || 0);
    const capitalSOLARS = capitalSOL * (currentSOLPriceARS || 0);
    document.getElementById('capitalSOL').innerHTML = `${capitalSOL.toFixed(8)} SOL`;
    document.getElementById('capitalSOLUSD').innerHTML = formatCurrencyUSD(capitalSOLUSD);
    document.getElementById('capitalSOLARS').innerHTML = formatCurrency(capitalSOLARS);

    const capitalBNB = bnbHoldings;
    const capitalBNBUSD = capitalBNB * (currentBNBPriceUSD || 0);
    const capitalBNBARS = capitalBNB * (currentBNBPriceARS || 0);
    document.getElementById('capitalBNB').innerHTML = `${capitalBNB.toFixed(8)} BNB`;
    document.getElementById('capitalBNBUSD').innerHTML = formatCurrencyUSD(capitalBNBUSD);
    document.getElementById('capitalBNBARS').innerHTML = formatCurrency(capitalBNBARS);

    const capitalNEXO = nexoHoldings;
    const capitalNEXOUSD = capitalNEXO * (currentNEXOPriceUSD || 0);
    const capitalNEXOARS = capitalNEXO * (currentNEXOPriceARS || 0);
    document.getElementById('capitalNEXO').innerHTML = `${capitalNEXO.toFixed(8)} NEXO`;
    document.getElementById('capitalNEXOUSD').innerHTML = formatCurrencyUSD(capitalNEXOUSD);
    document.getElementById('capitalNEXOARS').innerHTML = formatCurrency(capitalNEXOARS);

    // Billeteras
    const activeFilter = document.getElementById('capitalFilter')?.value || 'all';
    let totalBilleterasARS = 0;
    const accountsHtml = accounts.map(acc => {
        totalBilleterasARS += acc.balance;
        return `<div style="display:flex; justify-content:space-between; padding:6px 0; border-bottom:1px solid #f1f5f9;">
            <strong>${escapeHtml(acc.name)}</strong>
            <span>${formatCurrency(acc.balance)} | ${formatCurrencyUSD(acc.balance / dolarMEP)}</span>
        </div>`;
    }).join('');
    document.getElementById('accountsCapitalList').innerHTML = accountsHtml;
    document.getElementById('totalARSBalance').innerHTML = `${formatCurrency(totalBilleterasARS)} | ${formatCurrencyUSD(totalBilleterasARS / dolarMEP)}`;

    // CEDEARs + Acciones Argentinas (separados por tipo)
    let totalCedearUSD = 0, totalCedearARS = 0;
    let totalAccionesUSD = 0, totalAccionesARS = 0;
    const cedearData = [], accionData = [];

    Object.keys(cedearHoldings).filter(k => cedearHoldings[k] > 0).forEach(key => {
        const { ticker, broker } = cedearFromKey(key);
        const amount = cedearHoldings[key] || 0;
        const isArg = cedearMeta[key] && cedearMeta[key].type === 'accion_arg';

        if (isArg) {
            const priceARS = cedearPrices[ticker] || 0;
            const valueARS = amount * priceARS;
            const valueUSD = dolarMEP > 0 ? valueARS / dolarMEP : 0;
            totalAccionesUSD += valueUSD;
            totalAccionesARS += valueARS;
            accionData.push({ key, ticker, broker, amount, valueUSD, valueARS, percent: 0 });
        } else {
            const priceUSD = cedearPrices[ticker] || 0;
            const ratio = BYMA_RATIOS[ticker] || 1;
            const cedearPriceUSD = priceUSD / ratio;
            const cedearPriceARS = cedearPriceUSD * dolarMEP;
            const valueUSD = amount * cedearPriceUSD;
            const valueARS = amount * cedearPriceARS;
            totalCedearUSD += valueUSD;
            totalCedearARS += valueARS;
            cedearData.push({ key, ticker, broker, amount, valueUSD, valueARS, percent: 0 });
        }
    });
    cedearData.forEach(d => { d.percent = totalCedearARS > 0 ? (d.valueARS / totalCedearARS) * 100 : 0; });
    accionData.forEach(d => { d.percent = totalAccionesARS > 0 ? (d.valueARS / totalAccionesARS) * 100 : 0; });

    // Ordenar CEDEARs
    if (cedearSortBy === 'value') cedearData.sort((a, b) => b.valueARS - a.valueARS);
    else if (cedearSortBy === 'percent') cedearData.sort((a, b) => b.percent - a.percent);

    // Ordenar Acciones
    if (accionSortBy === 'value') accionData.sort((a, b) => b.valueARS - a.valueARS);
    else if (accionSortBy === 'percent') accionData.sort((a, b) => b.percent - a.percent);

    // ─── Render CEDEARs (agrupados por broker) ────────────────
    const brokerGroups = {};
    cedearData.forEach(item => {
        const g = item.broker || 'Sin broker';
        if (!brokerGroups[g]) brokerGroups[g] = [];
        brokerGroups[g].push(item);
    });

    let cedearCards = '';
    for (const [brokerName, items] of Object.entries(brokerGroups)) {
        const groupUSD = items.reduce((s, d) => s + d.valueUSD, 0);
        const groupARS = items.reduce((s, d) => s + d.valueARS, 0);
        const noteC = cedearBrokerNotes[brokerName] || '';
        const safeBN = brokerName.replace(/'/g, "\\'");
        cedearCards += `<div class="cedear-broker-header"><span>${brokerName}${noteC ? `<span class="broker-note">${noteC}</span>` : ''}<button class="broker-note-btn" onclick="editBrokerNote('${safeBN}')" title="Editar nota">✏️</button></span><span>${formatCurrencyUSD(groupUSD)} | ${formatCurrency(groupARS)}</span></div>`;
        cedearCards += items.map(item => {
            const { key, ticker, amount, valueUSD, valueARS } = item;
            const safeKey = key.replace(/'/g, "\\'");
            const imageUrl = cedearCustomImages[key] || cedearCustomImages[ticker] || cedearImages[ticker] || '';
            return `
            <div class="cedear-card" style="padding:10px; background:#f1f5f9; border-radius:8px; display:flex; justify-content:space-between; align-items:center; gap:10px;">
                <div style="display:flex; align-items:center; gap:10px; flex:1;">
                    ${imageUrl ? `<img src="${imageUrl}" style="width:40px;height:40px;object-fit:cover;border-radius:8px;">` : '<div style="width:40px;height:40px;background:#ccc;border-radius:8px;"></div>'}
                    <div style="flex:1;">
                        <div style="display: flex; justify-content: space-between; align-items: center;">
                            <span><strong>${ticker}</strong></span>
                            <span>${amount.toFixed(2)} unidades</span>
                        </div>
                        <div style="display: flex; justify-content: space-between; font-size: 0.85rem; color: #64748b; margin-top:4px;">
                            <span>${formatCurrencyUSD(valueUSD)}</span>
                            <span>${formatCurrency(valueARS)}</span>
                        </div>
                    </div>
                </div>
                <div style="display:flex;gap:4px;">
                    <button class="btn-edit" onclick="editCedear('${safeKey}')"><i class="fas fa-pencil-alt"></i></button>
                    <button class="btn-delete" onclick="deleteCedearHandler('${safeKey}')"><i class="fas fa-trash-alt"></i></button>
                </div>
            </div>`;
        }).join('');
    }

    document.getElementById('cedearsList').innerHTML = cedearCards || '<div style="padding:10px; color:#94a3b8;">Sin CEDEARs.</div>';
    document.getElementById('totalCedearUSD').innerHTML = formatCurrencyUSD(totalCedearUSD);
    document.getElementById('totalCedearARS').innerHTML = formatCurrency(totalCedearARS);

    // ─── Render Acciones Argentinas ───────────────────────────
    const brokerGroupsAcc = {};
    accionData.forEach(item => {
        const g = item.broker || 'Sin broker';
        if (!brokerGroupsAcc[g]) brokerGroupsAcc[g] = [];
        brokerGroupsAcc[g].push(item);
    });

    let accionCards = '';
    for (const [brokerName, items] of Object.entries(brokerGroupsAcc)) {
        const groupUSD = items.reduce((s, d) => s + d.valueUSD, 0);
        const groupARS = items.reduce((s, d) => s + d.valueARS, 0);
        const noteA = cedearBrokerNotes[brokerName] || '';
        const safeBNA = brokerName.replace(/'/g, "\\'");
        accionCards += `<div class="accion-arg-header"><span>${brokerName}${noteA ? `<span class="broker-note">${noteA}</span>` : ''}<button class="broker-note-btn" onclick="editBrokerNote('${safeBNA}')" title="Editar nota">✏️</button></span><span>${formatCurrencyUSD(groupUSD)} | ${formatCurrency(groupARS)}</span></div>`;
        accionCards += items.map(item => {
            const { key, ticker, amount, valueUSD, valueARS } = item;
            const safeKey = key.replace(/'/g, "\\'");
            const mervalLogo = MERVAL_STOCKS[ticker] ? MERVAL_STOCKS[ticker].logo : '';
            const imageUrl = cedearCustomImages[key] || cedearCustomImages[ticker] || mervalLogo || '';
            const nameLabel = MERVAL_STOCKS[ticker] ? ` <span style="font-size:0.75rem;color:#64748b;">${MERVAL_STOCKS[ticker].name}</span>` : '';
            return `
            <div class="cedear-card" style="padding:10px; background:#f0fdf4; border-radius:8px; display:flex; justify-content:space-between; align-items:center; gap:10px;">
                <div style="display:flex; align-items:center; gap:10px; flex:1;">
                    ${imageUrl ? `<img src="${imageUrl}" style="width:40px;height:40px;object-fit:cover;border-radius:8px;">` : '<div style="width:40px;height:40px;background:#bbf7d0;border-radius:8px;display:flex;align-items:center;justify-content:center;font-size:1.1rem;">&#127462;&#127479;</div>'}
                    <div style="flex:1;">
                        <div style="display: flex; justify-content: space-between; align-items: center;">
                            <span><strong>${ticker}</strong>${nameLabel}</span>
                            <span>${amount.toFixed(2)} acc.</span>
                        </div>
                        <div style="display: flex; justify-content: space-between; font-size: 0.85rem; color: #64748b; margin-top:4px;">
                            <span>${formatCurrencyUSD(valueUSD)}</span>
                            <span>${formatCurrency(valueARS)}</span>
                        </div>
                    </div>
                </div>
                <div style="display:flex;gap:4px;">
                    <button class="btn-edit" onclick="editCedear('${safeKey}')"><i class="fas fa-pencil-alt"></i></button>
                    <button class="btn-delete" onclick="deleteCedearHandler('${safeKey}')"><i class="fas fa-trash-alt"></i></button>
                </div>
            </div>`;
        }).join('');
    }

    if (document.getElementById('accionesList')) {
        document.getElementById('accionesList').innerHTML = accionCards || '<div style="padding:10px; color:#94a3b8;">Sin acciones argentinas.</div>';
    }
    if (document.getElementById('totalAccionesUSD')) document.getElementById('totalAccionesUSD').innerHTML = formatCurrencyUSD(totalAccionesUSD);
    if (document.getElementById('totalAccionesARS')) document.getElementById('totalAccionesARS').innerHTML = formatCurrency(totalAccionesARS);

    // Totales generales
    const totalUSD = capitalUSDUSD + capitalBTCUSD + capitalSOLUSD + capitalBNBUSD + capitalNEXOUSD + (totalBilleterasARS / dolarMEP) + totalCedearUSD + totalAccionesUSD;
    const totalARS = capitalUSDARS + capitalBTCARS + capitalSOLARS + capitalBNBARS + capitalNEXOARS + totalBilleterasARS + totalCedearARS + totalAccionesARS;
    document.getElementById('totalWealth').innerHTML = formatCurrency(totalARS);
    document.getElementById('totalWealthUSD').innerHTML = formatCurrencyUSD(totalUSD);

    // % que representa cada cartel sobre el patrimonio total (ARS)
    const pctOfTotal = (valueARS) => totalARS > 0 ? `${((valueARS / totalARS) * 100).toFixed(2)}%` : '0%';
    if (document.getElementById('capitalUSDPercent')) document.getElementById('capitalUSDPercent').innerHTML = pctOfTotal(capitalUSDARS);
    if (document.getElementById('capitalBTCPercent')) document.getElementById('capitalBTCPercent').innerHTML = pctOfTotal(capitalBTCARS);
    if (document.getElementById('capitalSOLPercent')) document.getElementById('capitalSOLPercent').innerHTML = pctOfTotal(capitalSOLARS);
    if (document.getElementById('capitalBNBPercent')) document.getElementById('capitalBNBPercent').innerHTML = pctOfTotal(capitalBNBARS);
    if (document.getElementById('capitalNEXOPercent')) document.getElementById('capitalNEXOPercent').innerHTML = pctOfTotal(capitalNEXOARS);
    if (document.getElementById('totalBilleterasPercent')) document.getElementById('totalBilleterasPercent').innerHTML = pctOfTotal(totalBilleterasARS);
    if (document.getElementById('totalCedearPercent')) document.getElementById('totalCedearPercent').innerHTML = pctOfTotal(totalCedearARS);
    if (document.getElementById('totalAccionesPercent')) document.getElementById('totalAccionesPercent').innerHTML = pctOfTotal(totalAccionesARS);

    // Filtros de visibilidad
    const usdSection = document.getElementById('capitalUSDSection');
    const btcSection = document.getElementById('capitalBTCSection');
    const solSection = document.getElementById('capitalSOLSection');
    const bnbSection = document.getElementById('capitalBNBSection');
    const nexoSection = document.getElementById('capitalNEXOSection');
    const billeterasSection = document.getElementById('capitalBilleterasSection');
    const cedearSection = document.getElementById('capitalCedearSection');

    if (usdSection) usdSection.style.display = (activeFilter === 'all' || activeFilter === 'usd') ? '' : 'none';
    if (btcSection) btcSection.style.display = (activeFilter === 'all' || activeFilter === 'btc') ? '' : 'none';
    if (solSection) solSection.style.display = (activeFilter === 'all' || activeFilter === 'sol') ? '' : 'none';
    if (bnbSection) bnbSection.style.display = (activeFilter === 'all' || activeFilter === 'bnb') ? '' : 'none';
    if (nexoSection) nexoSection.style.display = (activeFilter === 'all' || activeFilter === 'nexo') ? '' : 'none';
    if (billeterasSection) billeterasSection.style.display = (activeFilter === 'all' || activeFilter === 'billeteras') ? '' : 'none';
    if (cedearSection) cedearSection.style.display = (activeFilter === 'all' || activeFilter === 'cedears') ? '' : 'none';
    const accSection = document.getElementById('capitalAccionesSection');
    if (accSection) accSection.style.display = (activeFilter === 'all' || activeFilter === 'acciones') ? '' : 'none';

    // ─── Render Historial de Eliminados ──────────────────────
    const deletedKeys = Object.keys(cedearDeleted);
    const deletedSection = document.getElementById('capitalDeletedSection');
    const deletedListEl = document.getElementById('deletedList');

    if (deletedSection) {
        deletedSection.style.display = (deletedKeys.length > 0 && activeFilter === 'all') ? '' : 'none';
    }

    if (deletedListEl && deletedKeys.length > 0) {
        const sorted = [...deletedKeys].sort((a, b) => {
            const da = cedearDeleted[a].deletedAt || '';
            const db = cedearDeleted[b].deletedAt || '';
            return db.localeCompare(da);
        });
        deletedListEl.innerHTML = sorted.map(key => {
            const { ticker, broker } = cedearFromKey(key);
            const d = cedearDeleted[key];
            const isArg = d.type === 'accion_arg';
            const priceLabel = isArg
                ? `${formatCurrency(d.price || 0)}`
                : `${formatCurrencyUSD(d.price || 0)}`;
            const mervalName = MERVAL_STOCKS[ticker] ? MERVAL_STOCKS[ticker].name : '';
            const dateStr = d.deletedAt
                ? new Date(d.deletedAt).toLocaleDateString('es-AR', { day:'2-digit', month:'2-digit', year:'numeric' })
                : '–';
            const brokerStr = broker || 'Sin broker';
            const safeKey = key.replace(/'/g, "\\'");
            const imgSrc = d.imageUrl || (isArg && MERVAL_STOCKS[ticker] ? MERVAL_STOCKS[ticker].logo : '') || cedearImages[ticker] || '';
            return `
            <div class="deleted-cedear-item">
                <div style="display:flex; align-items:center; gap:10px; flex:1;">
                    ${imgSrc ? `<img src="${imgSrc}" style="width:32px;height:32px;object-fit:cover;border-radius:6px;filter:grayscale(0.8);opacity:0.6;">` : '<div style="width:32px;height:32px;background:#e2e8f0;border-radius:6px;"></div>'}
                    <div style="flex:1;">
                        <div style="font-weight:600; font-size:0.85rem; color:#94a3b8; text-decoration:line-through;">
                            ${ticker}${mervalName ? ` — ${mervalName}` : ''}
                        </div>
                        <div style="font-size:0.72rem; color:#94a3b8; margin-top:2px;">
                            ${brokerStr} · ${(d.amount||0).toFixed(2)} unid. · ${isArg?'ARS':'USD'}: ${priceLabel} · ${dateStr}
                        </div>
                    </div>
                </div>
                <div style="display:flex; gap:6px; flex-shrink:0;">
                    <button class="btn-restore" onclick="restoreCedear('${safeKey}')" title="Restaurar a cartera">↩ Restaurar</button>
                    <button class="btn-perm-delete" onclick="permanentDeleteCedear('${safeKey}')" title="Eliminar definitivamente"><i class="fas fa-trash-alt"></i></button>
                </div>
            </div>`;
        }).join('');
    }
}

function updateExpenseAccountFilter() {
    const select = document.getElementById('expenseAccountFilter');
    if (select) {
        const currentVal = select.value;
        select.innerHTML = '<option value="all">Todas las billeteras</option>' +
            accounts.map(a => `<option value="${a.id}" ${currentVal === a.id ? 'selected' : ''}>${escapeHtml(a.name)}</option>`).join('');
        select.addEventListener('change', () => renderExpenseReport());
    }
}

// ========== DASHBOARD ==========
function renderDashboard() {
    const dashboardMonth = document.getElementById('dashboardMonthSelect')?.value;
    let totalIncome = 0, totalExpense = 0;
    if (Array.isArray(transactions)) {
        transactions.forEach(t => {
            const amt = parseFloat(t.amount);
            if (dashboardMonth && t.date.slice(0, 7) !== dashboardMonth) return;
            if (t.type === 'ingreso') totalIncome += amt;
            else if (t.type === 'gasto') totalExpense += amt;
        });
    }
    
    // El balance total debe ser histórico acumulado hasta el final de ese mes
    let totalBalance = 0;
    if (Array.isArray(transactions)) {
        transactions.forEach(t => {
            if (dashboardMonth && t.date.slice(0, 7) > dashboardMonth) return;
            const amt = parseFloat(t.amount);
            if (t.type === 'ingreso') totalBalance += amt;
            else if (t.type === 'gasto') totalBalance -= amt;
        });
    }
    
    const totalBalanceElem = document.getElementById('totalBalance');
    const totalIncomeElem = document.getElementById('totalIncome');
    const totalExpenseElem = document.getElementById('totalExpense');
    if (totalBalanceElem) totalBalanceElem.innerHTML = formatCurrency(totalBalance);
    if (totalIncomeElem) totalIncomeElem.innerHTML = formatCurrency(totalIncome);
    if (totalExpenseElem) totalExpenseElem.innerHTML = formatCurrency(totalExpense);
    
    let recentFiltered = Array.isArray(transactions) ? [...transactions] : [];
    if (dashboardMonth) {
        recentFiltered = recentFiltered.filter(t => t.date.slice(0, 7) === dashboardMonth);
    }
    const recent = recentFiltered.sort((a,b) => new Date(b.date) - new Date(a.date)).slice(0,5);
    const container = document.getElementById('recentTransactionsList');
    if (container) {
        container.innerHTML = recent.map(t => {
            let desc = escapeHtml(t.note) || (t.type==='ingreso'?'Ingreso':'Gasto');
            let meta = "";
            let amountClass = t.type;
            let amountSign = t.type === 'ingreso' ? '+' : '-';
            let iconClass = t.type;
            let iconHtml = `<i class="fas ${t.type==='ingreso'?'fa-arrow-down':'fa-arrow-up'}"></i>`;
            let amountStyle = "";
            
            if (t.type === 'transferencia') {
                desc = escapeHtml(t.note) || 'Transferencia';
                meta = `${formatDate(t.date)} • ${getAccountName(t.accId)} ➜ ${getAccountName(t.destAccId)}`;
                amountClass = "transfer";
                amountSign = "";
                iconClass = "transfer";
                iconHtml = `<i class="fas fa-exchange-alt"></i>`;
                amountStyle = "color:#64748b;";
            } else {
                meta = `${formatDate(t.date)} • ${getCategoryName(t.catId)}`;
            }
            
            return `
                <div class="transaction-item">
                    <div class="transaction-info">
                        <div class="transaction-icon ${iconClass}">${iconHtml}</div>
                        <div class="transaction-details">
                            <div class="transaction-description">${desc}</div>
                            <div class="transaction-meta">${meta}</div>
                        </div>
                    </div>
                    <div class="transaction-amount ${amountClass}" style="${amountStyle}">${amountSign} ${formatCurrency(t.amount)}</div>
                </div>
            `;
        }).join('');
    }
    updateExpenseChart();
    updateIncomeChart();
    updateBalanceChart();
}

function updateExpenseChart() {
    const ctx = document.getElementById('expenseChart')?.getContext('2d');
    if (!ctx) return;
    const expensesByCat = {};
    const dashboardMonth = document.getElementById('dashboardMonthSelect')?.value;
    if (Array.isArray(transactions)) {
        transactions.forEach(t => {
            if (t.type === 'gasto') {
                if (dashboardMonth && t.date.slice(0, 7) !== dashboardMonth) return;
                const catName = getCategoryName(t.catId);
                expensesByCat[catName] = (expensesByCat[catName] || 0) + parseFloat(t.amount);
            }
        });
    }
    const labels = Object.keys(expensesByCat);
    const data = Object.values(expensesByCat);
    const colors = labels.map((_, i) => `hsl(${(i * 360 / Math.max(labels.length,1)) % 360}, 70%, 60%)`);
    if (currentCharts.expense) currentCharts.expense.destroy();
    
    const isBar = chartTypes.expense === 'bar';
    currentCharts.expense = new Chart(ctx, {
        type: isBar ? 'bar' : 'doughnut',
        plugins: [ChartDataLabels],
        data: { labels, datasets: [{ label: 'Gastos', data, backgroundColor: colors, borderWidth: 0, borderRadius: isBar ? 6 : 0 }] },
        options: {
            indexAxis: isBar ? 'y' : undefined,
            responsive: true,
            maintainAspectRatio: true,
            plugins: {
                legend: { display: !isBar, position: 'bottom' },
                datalabels: {
                    display: true,
                    color: isBar ? '#1e293b' : '#ffffff',
                    anchor: isBar ? 'end' : 'center',
                    align: isBar ? 'end' : 'center',
                    offset: isBar ? 4 : 0,
                    font: { weight: 'bold', size: 9 },
                    formatter: (value, context) => {
                        const total = context.dataset.data.reduce((a,b) => a + b, 0);
                        const percentage = total > 0 ? ((value / total) * 100).toFixed(1) : 0;
                        return `${formatCurrency(value)} (${percentage}%)`;
                    }
                },
                tooltip: {
                    callbacks: {
                        label: function(context) {
                            const label = context.label || '';
                            const value = context.raw;
                            const total = context.dataset.data.reduce((a,b) => a + b, 0);
                            const percentage = ((value / total) * 100).toFixed(1);
                            return `${label}: ${formatCurrency(value)} (${percentage}%)`;
                        }
                    }
                }
            },
            scales: isBar ? {
                x: { beginAtZero: true, ticks: { callback: (value) => formatCurrency(value) } }
            } : {}
        }
    });
}

function updateIncomeChart() {
    const ctx = document.getElementById('incomeChart')?.getContext('2d');
    if (!ctx) return;
    const incomesByCat = {};
    const dashboardMonth = document.getElementById('dashboardMonthSelect')?.value;
    if (Array.isArray(transactions)) {
        transactions.forEach(t => {
            if (t.type === 'ingreso') {
                if (dashboardMonth && t.date.slice(0, 7) !== dashboardMonth) return;
                const catName = getCategoryName(t.catId);
                incomesByCat[catName] = (incomesByCat[catName] || 0) + parseFloat(t.amount);
            }
        });
    }
    const labels = Object.keys(incomesByCat);
    const data = Object.values(incomesByCat);
    const colors = labels.map((_, i) => `hsl(${(i * 360 / Math.max(labels.length,1)) % 360}, 70%, 60%)`);
    if (currentCharts.income) currentCharts.income.destroy();
    
    const isBar = chartTypes.income === 'bar';
    currentCharts.income = new Chart(ctx, {
        type: isBar ? 'bar' : 'doughnut',
        plugins: [ChartDataLabels],
        data: { labels, datasets: [{ label: 'Ingresos', data, backgroundColor: colors, borderWidth: 0, borderRadius: isBar ? 6 : 0 }] },
        options: {
            indexAxis: isBar ? 'y' : undefined,
            responsive: true,
            maintainAspectRatio: true,
            plugins: {
                legend: { display: !isBar, position: 'bottom' },
                datalabels: {
                    display: true,
                    color: isBar ? '#1e293b' : '#ffffff',
                    anchor: isBar ? 'end' : 'center',
                    align: isBar ? 'end' : 'center',
                    offset: isBar ? 4 : 0,
                    font: { weight: 'bold', size: 9 },
                    formatter: (value, context) => {
                        const total = context.dataset.data.reduce((a,b) => a + b, 0);
                        const percentage = total > 0 ? ((value / total) * 100).toFixed(1) : 0;
                        return `${formatCurrency(value)} (${percentage}%)`;
                    }
                },
                tooltip: {
                    callbacks: {
                        label: function(context) {
                            const label = context.label || '';
                            const value = context.raw;
                            const total = context.dataset.data.reduce((a,b) => a + b, 0);
                            const percentage = ((value / total) * 100).toFixed(1);
                            return `${label}: ${formatCurrency(value)} (${percentage}%)`;
                        }
                    }
                }
            },
            scales: isBar ? {
                x: { beginAtZero: true, ticks: { callback: (value) => formatCurrency(value) } }
            } : {}
        }
    });
}

function updateBalanceChart() {
    const ctx = document.getElementById('balanceChart')?.getContext('2d');
    if (!ctx) return;
    const dashboardMonth = document.getElementById('dashboardMonthSelect')?.value;
    const labels = accounts.map(a => a.name);
    const balances = accounts.map(a => {
        if (!dashboardMonth) return a.balance || 0;
        let bal = 0;
        transactions.forEach(t => {
            if (t.date.slice(0, 7) <= dashboardMonth) {
                if (t.type === 'transferencia') {
                    if (t.accId === a.id) bal -= parseFloat(t.amount) || 0;
                    if (t.destAccId === a.id) bal += parseFloat(t.amount) || 0;
                } else if (t.accId === a.id) {
                    if (t.type === 'ingreso') bal += parseFloat(t.amount) || 0;
                    else bal -= parseFloat(t.amount) || 0;
                }
            }
        });
        return bal;
    });
    const colors = accounts.map(a => {
        if (a.color.includes('emerald')) return '#10b981';
        if (a.color.includes('blue')) return '#3b82f6';
        if (a.color.includes('purple')) return '#8b5cf6';
        if (a.color.includes('amber')) return '#f59e0b';
        if (a.color.includes('rose')) return '#ec4899';
        return '#06b6d4';
    });
    if (currentCharts.balance) currentCharts.balance.destroy();
    currentCharts.balance = new Chart(ctx, {
        type: 'bar',
        data: { labels, datasets: [{ label: 'Saldo', data: balances, backgroundColor: colors, borderRadius: 8 }] },
        options: { responsive: true, maintainAspectRatio: true, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { callback: (value) => formatCurrency(value) } } } }
    });
    updateWalletDetails();
}

function updateWalletDetails() {
    const tbody = document.getElementById('walletDetailsBody');
    if (!tbody) return;
    const totalBalance = accounts.reduce((sum, a) => sum + (a.balance || 0), 0);
    if (totalBalance === 0 || accounts.length === 0) {
        tbody.innerHTML = '<tr><td colspan="3" style="text-align:center;">No hay billeteras</td></tr>';
        return;
    }
    tbody.innerHTML = accounts.map(acc => {
        const percentage = ((acc.balance / totalBalance) * 100).toFixed(1);
        return `
            <tr onclick="filterTransactionsByAccount('${acc.id}')" style="cursor:pointer;" title="Hacé clic para ver todas las transacciones de esta billetera">
                <td style="color: #3b82f6; font-weight: 500;">${escapeHtml(acc.name)}</td>
                <td>${formatCurrency(acc.balance)}</td>
                <td>${percentage}%</td>
            </tr>
        `;
    }).join('');
}

// ========== RENDERIZADO DE LISTAS ==========
function renderTransactionsList() {
    const tbody = document.getElementById('transactionsList');
    if (!tbody) return;
    let filtered = Array.isArray(transactions) ? [...transactions] : [];
    const typeFilter = document.getElementById('filterType')?.value;
    const accountFilter = document.getElementById('filterAccount')?.value;
    const categoryFilter = document.getElementById('filterCategory')?.value;
    const monthFilter = document.getElementById('filterMonth')?.value;
    
    // Add support for filtering transfers by source or destination account
    if (typeFilter && typeFilter !== 'all') filtered = filtered.filter(t => t.type === typeFilter);
    if (accountFilter && accountFilter !== 'all') filtered = filtered.filter(t => t.accId === accountFilter || t.destAccId === accountFilter);
    if (categoryFilter && categoryFilter !== 'all') filtered = filtered.filter(t => t.catId === categoryFilter);
    if (monthFilter) filtered = filtered.filter(t => t.date.slice(0,7) === monthFilter);
    
    filtered.sort((a,b) => new Date(b.date) - new Date(a.date));
    if (filtered.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;">No hay transacciones</td></tr>';
        return;
    }
    
    let netTotal = 0;
    filtered.forEach(t => {
        if (t.type === 'ingreso') netTotal += parseFloat(t.amount) || 0;
        else if (t.type === 'gasto') netTotal -= parseFloat(t.amount) || 0;
    });

    let html = filtered.map(t => {
        const catImg = t.type === 'transferencia' ? '' : getCategoryImage(t.catId);
        const noteText = escapeHtml(t.note) || (t.type === 'ingreso' ? 'Ingreso' : (t.type === 'transferencia' ? 'Transferencia' : 'Gasto'));
        
        let catHtml = '';
        if (t.type === 'transferencia') {
            catHtml = `<span style="background:#3b82f620; color:#3b82f6; padding:4px 8px; border-radius:8px;">Transferencia</span>`;
        } else {
            catHtml = `<span style="background:${getCategoryColor(t.catId)}20; color:${getCategoryColor(t.catId)}; padding:4px 8px; border-radius:8px;">${getCategoryName(t.catId)}</span>`;
        }
        
        let walletHtml = '';
        if (t.type === 'transferencia') {
            walletHtml = `${getAccountName(t.accId)} <i class="fas fa-exchange-alt" style="color:#64748b;font-size:0.8rem;margin:0 4px;"></i> ${getAccountName(t.destAccId)}`;
        } else {
            walletHtml = getAccountName(t.accId);
        }
        
        let amountHtml = '';
        if (t.type === 'transferencia') {
            amountHtml = `<span style="color:#3b82f6;">${formatCurrency(t.amount)}</span>`;
        } else {
            amountHtml = `<span style="color:${t.type === 'ingreso' ? '#10b981' : '#ef4444'};">${t.type === 'ingreso' ? '+' : '-'} ${formatCurrency(t.amount)}</span>`;
        }
        
        return `
            <tr>
                <td>${formatDate(t.date)}</td>
                <td>${catImg ? `<img src="${catImg}" class="transaction-img" style="width:40px;height:40px;object-fit:cover;border-radius:8px;">` : '—'}</td>
                <td>${noteText}</td>
                <td>${catHtml}</td>
                <td>${walletHtml}</td>
                <td>${amountHtml}</td>
                <td><button class="btn-edit" onclick="editTransaction('${t.id}')"><i class="fas fa-pencil-alt"></i></button><button class="btn-delete" onclick="deleteTransactionHandler('${t.id}')"><i class="fas fa-trash-alt"></i></button></td>
            </tr>
        `;
    }).join('');

    html += `
        <tr style="font-weight: bold; background: #f8fafc; border-top: 2px solid #e2e8f0;">
            <td colspan="5" style="text-align: right; padding: 12px 16px;">Total Filtrado:</td>
            <td style="color: ${netTotal >= 0 ? '#10b981' : '#ef4444'}; padding: 12px 16px;">
                ${netTotal >= 0 ? '+' : ''}${formatCurrency(netTotal)}
            </td>
            <td></td>
        </tr>
    `;
    tbody.innerHTML = html;
}

function renderAccountsList() {
    const container = document.getElementById('accountsList');
    if (!container) return;
    if (!Array.isArray(accounts) || accounts.length === 0) { container.innerHTML = '<div class="empty-state">No hay billeteras. Crea una nueva.</div>'; return; }
    container.innerHTML = accounts.map(acc => {
        const accTx = Array.isArray(transactions) ? transactions : [];
        const totalIngreso = accTx.filter(t => t.accId === acc.id && t.type === 'ingreso').reduce((s, t) => s + (parseFloat(t.amount) || 0), 0);
        const totalGasto = accTx.filter(t => t.accId === acc.id && t.type === 'gasto').reduce((s, t) => s + (parseFloat(t.amount) || 0), 0);
        const totalTransferSaliente = accTx.filter(t => t.accId === acc.id && t.type === 'transferencia').reduce((s, t) => s + (parseFloat(t.amount) || 0), 0);
        const totalTransferEntrante = accTx.filter(t => t.destAccId === acc.id && t.type === 'transferencia').reduce((s, t) => s + (parseFloat(t.amount) || 0), 0);
        const saldo = totalIngreso - totalGasto - totalTransferSaliente + totalTransferEntrante;
        return `
        <div class="account-card">
            <div class="account-info">
                <div class="account-icon ${acc.color}">
                    ${acc.imageUrl ? `<img src="${acc.imageUrl}" style="width:40px;height:40px;object-fit:cover;border-radius:12px;">` : `<i class="fas ${acc.icon}"></i>`}
                </div>
                <div class="account-details">
                    <h4>${escapeHtml(acc.name)}</h4>
                    <span class="account-balance">${formatCurrency(acc.balance)}</span>
                    <div style="margin-top:8px; font-size:0.78rem; color:#64748b; display:grid; gap:2px;">
                        <div>Total Ingresos: <strong style="color:#10b981;">${formatCurrency(totalIngreso)}</strong></div>
                        <div>Total Gastos: <strong style="color:#ef4444;">${formatCurrency(totalGasto)}</strong></div>
                        <div>Transferencia Saliente: <strong style="color:#ef4444;">${formatCurrency(totalTransferSaliente)}</strong></div>
                        <div>Transferencia Entrante: <strong style="color:#10b981;">${formatCurrency(totalTransferEntrante)}</strong></div>
                        <div>Saldo: <strong style="color:${saldo >= 0 ? '#10b981' : '#ef4444'};">${formatCurrency(saldo)}</strong></div>
                    </div>
                </div>
            </div>
            <div class="account-actions">
                <button class="btn-edit" onclick="editAccount('${acc.id}')"><i class="fas fa-pencil-alt"></i></button>
                <button class="btn-delete" onclick="deleteAccountHandler('${acc.id}')"><i class="fas fa-trash-alt"></i></button>
            </div>
        </div>
    `;
    }).join('');
}

function renderCategoriesList() {
    const container = document.getElementById('categoriesList');
    if (!container) return;
    if (!Array.isArray(categories) || categories.length === 0) { container.innerHTML = '<div class="empty-state">No hay categorías. Crea una nueva.</div>'; return; }

    const parents = categories.filter(c => !c.parentId);

    function catIcon(cat, size = 48) {
        return cat.imageUrl
            ? `<img src="${cat.imageUrl}" style="width:${size}px;height:${size}px;object-fit:cover;border-radius:${size/4}px;flex-shrink:0;">`
            : `<div style="background:${cat.color};width:${size}px;height:${size}px;border-radius:${size/4}px;flex-shrink:0;"></div>`;
    }

    // Use flex column layout for grouped display
    container.style.display = 'flex';
    container.style.flexDirection = 'column';
    container.style.gap = '16px';

    container.innerHTML = parents.map(cat => {
        const subs = categories.filter(c => c.parentId === cat.id);
        const subsBadge = subs.length ? `<span style="font-size:0.7rem;background:#f1f5f9;color:#64748b;padding:2px 8px;border-radius:20px;margin-left:8px;">${subs.length} sub</span>` : '';

        const subsHtml = subs.map(sub => `
            <div style="display:flex;align-items:center;justify-content:space-between;padding:10px 14px;background:#f8fafc;border-radius:12px;">
                <div style="display:flex;align-items:center;gap:10px;">
                    ${catIcon(sub, 36)}
                    <div>
                        <strong style="font-size:0.875rem;">${escapeHtml(sub.name)}</strong>
                        <div style="font-size:0.7rem;color:#94a3b8;">subcategoría de ${escapeHtml(cat.name)}</div>
                    </div>
                </div>
                <div class="account-actions">
                    <button class="btn-edit" onclick="editCategory('${sub.id}')"><i class="fas fa-pencil-alt"></i></button>
                    <button class="btn-delete" onclick="deleteCategoryHandler('${sub.id}')"><i class="fas fa-trash-alt"></i></button>
                </div>
            </div>
        `).join('');

        return `
            <div style="background:white;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
                <div style="display:flex;align-items:center;justify-content:space-between;padding:16px 20px;">
                    <div style="display:flex;align-items:center;gap:14px;">
                        ${catIcon(cat, 48)}
                        <div>
                            <div style="display:flex;align-items:center;">
                                <strong>${escapeHtml(cat.name)}</strong>${subsBadge}
                            </div>
                            <div style="font-size:0.75rem;color:#64748b;margin-top:2px;">${cat.color}</div>
                        </div>
                    </div>
                    <div class="account-actions">
                        <button class="btn-edit" onclick="editCategory('${cat.id}')"><i class="fas fa-pencil-alt"></i></button>
                        <button class="btn-delete" onclick="deleteCategoryHandler('${cat.id}')"><i class="fas fa-trash-alt"></i></button>
                    </div>
                </div>
                ${subs.length ? `
                <div style="border-left:3px solid ${cat.color};margin:0 20px 12px 20px;padding-left:12px;display:flex;flex-direction:column;gap:8px;">
                    ${subsHtml}
                </div>` : ''}
                <div style="padding:0 20px 14px;">
                    <button class="btn-secondary" style="font-size:0.78rem;padding:5px 14px;" onclick="addSubcategory('${cat.id}')">
                        <i class="fas fa-plus"></i> Agregar subcategoría
                    </button>
                </div>
            </div>
        `;
    }).join('');
}

function renderBudgetsList() {
    const container = document.getElementById('budgetsList');
    if (!container) return;
    if (!Array.isArray(budgets)) budgets = [];
    const selectedMonth = document.getElementById('budgetMonthSelect')?.value || new Date().toISOString().slice(0,7);
    const monthly = budgets.filter(b => b.month === selectedMonth);

    // Gastos del mes que no pertenecen a ninguna categoría presupuestada ("gastos extras")
    const budgetedCatIds = new Set(monthly.map(b => b.categoryId));
    const extraTransactions = Array.isArray(transactions)
        ? transactions.filter(t => t.type === 'gasto' && t.date.slice(0,7) === selectedMonth && !budgetedCatIds.has(t.catId))
        : [];
    const extraTotal = extraTransactions.reduce((sum, t) => sum + parseFloat(t.amount), 0);

    // Gasto total real del mes (presupuestado + extra), usado para el % de cada tarjeta
    const totalExpenseForPercent = Array.isArray(transactions)
        ? transactions.filter(t => t.type === 'gasto' && t.date.slice(0,7) === selectedMonth).reduce((sum, t) => sum + parseFloat(t.amount), 0)
        : 0;
    const pctOfTotalSpent = (amount) => totalExpenseForPercent > 0 ? `${((amount / totalExpenseForPercent) * 100).toFixed(2)}%` : '0%';

    if (monthly.length === 0 && extraTotal === 0) {
        container.innerHTML = '<div class="empty-state">Sin presupuestos para este mes. Crea uno.</div>';
        return;
    }
    const extraCardHtml = extraTotal > 0 ? `
        <div class="budget-card" style="cursor:pointer; background:#fff7ed; border:1px solid #fed7aa;" onclick="openExtraExpensesModal()">
            <div class="budget-info">
                <div style="display:flex; align-items:center; gap:10px;">
                    <div style="width:32px;height:32px;background:#f97316;border-radius:8px;display:flex;align-items:center;justify-content:center;">
                        <i class="fas fa-exclamation-circle" style="color:#fff;"></i>
                    </div>
                    <strong>Gastos Extras</strong>
                </div>
                <div class="budget-amount">Total: ${formatCurrency(extraTotal)} <span style="color:#64748b;">(${pctOfTotalSpent(extraTotal)} del gasto total)</span></div>
                <div style="font-size:0.75rem; color:#f97316; margin-top:4px;">Sin categoría presupuestada · Click para ver detalle</div>
            </div>
        </div>` : '';
    container.innerHTML = monthly.map(b => {
        const cat = categories.find(c => c.id === b.categoryId);
        const parentCat = cat && cat.parentId ? categories.find(p => p.id === cat.parentId) : null;
        const catName = cat ? cat.name : 'Categoría';
        const catImg = cat ? (cat.imageUrl || (parentCat && parentCat.imageUrl) || '') : '';
        const spent = Array.isArray(transactions) ? transactions.filter(t => t.catId === b.categoryId && t.type === 'gasto' && t.date.slice(0,7) === selectedMonth).reduce((sum, t) => sum + parseFloat(t.amount), 0) : 0;
        const percent = (spent / b.amount) * 100;
        const exceeded = spent > b.amount;
        const isPaid = spent >= b.amount;
        const dueInfo = b.dueDate ? getDueDateInfo(b.dueDate, isPaid) : null;
        return `
            <div class="budget-card">
                <div class="budget-info">
                    <div style="display:flex; align-items:center; gap:10px;">
                        ${catImg ? `<img src="${catImg}" style="width:32px;height:32px;object-fit:cover;border-radius:8px;">` : `<div style="width:32px;height:32px;background:${cat?.color || '#ccc'};border-radius:8px;"></div>`}
                        <div>
                            ${parentCat ? `<div style="font-size:0.72rem; color:#94a3b8; line-height:1.2;">${escapeHtml(parentCat.name)}</div>` : ''}
                            <strong>${escapeHtml(catName)}</strong>
                        </div>
                    </div>
                    <div class="budget-amount">Presupuestado: ${formatCurrency(b.amount)} | Gastado: ${formatCurrency(spent)} <span style="color:#64748b;">(${pctOfTotalSpent(spent)} del gasto total)</span></div>
                    <div class="budget-progress"><div class="budget-progress-bar ${exceeded ? 'exceeded' : ''}" style="width: ${Math.min(percent,100)}%"></div></div>
                    ${exceeded ? '<span style="color:#ef4444; font-size:0.75rem;">¡Superaste el presupuesto!</span>' : ''}
                    ${b.dueDate ? `<div style="font-size:0.78rem; color:#64748b; margin-top:4px;"><i class="fas fa-calendar"></i> Vence: ${formatDate(b.dueDate)} <span style="color:${dueInfo.color}; font-weight:600;">(${dueInfo.label})</span></div>` : ''}
                    <div style="display:flex; gap:8px; margin-top:8px; flex-wrap:wrap;">
                        <button class="btn-secondary" style="font-size:0.78rem; padding:5px 10px; display:flex; align-items:center; gap:4px; ${b.replicated ? 'background:#10b981; color:#fff; border-color:#10b981;' : ''}" onclick="replicateBudgetToNextMonth('${b.id}')" title="${b.replicated ? 'Ya replicado al mes siguiente (tocá de nuevo para desmarcar)' : 'Replicar este presupuesto al mes siguiente'}">
                            <i class="fas ${b.replicated ? 'fa-check-circle' : 'fa-calendar-plus'}"></i> ${b.replicated ? 'Replicado' : 'Replicar mes sig.'}
                        </button>
                        <button class="btn-primary" style="font-size:0.78rem; padding:5px 10px; display:flex; align-items:center; gap:4px;" onclick="addTransactionFromBudget('${b.categoryId}', ${b.amount})" title="Agregar gasto autocompletado para esta categoría">
                            <i class="fas fa-plus"></i> Agregar gasto
                        </button>
                    </div>
                </div>
                <div class="account-actions" style="align-self: flex-start; margin-top: 4px;">
                    <button class="btn-edit" onclick="editBudget('${b.id}')"><i class="fas fa-pencil-alt"></i></button>
                    <button class="btn-delete" onclick="deleteBudget('${b.id}')"><i class="fas fa-trash"></i></button>
                </div>
            </div>
        `;
    }).join('') + extraCardHtml;
    const totalBudget = monthly.reduce((sum, b) => sum + b.amount, 0);
    const totalSpent = monthly.reduce((sum, b) => {
        const spent = Array.isArray(transactions) ? transactions.filter(t => t.catId === b.categoryId && t.type === 'gasto' && t.date.slice(0,7) === selectedMonth).reduce((sumT, t) => sumT + parseFloat(t.amount), 0) : 0;
        return sum + spent;
    }, 0);
    
    // Calcular Ingresos Reales vs Gastos Reales Totales del mes
    const totalIncome = Array.isArray(transactions) ? transactions.filter(t => t.type === 'ingreso' && t.date.slice(0,7) === selectedMonth).reduce((sum, t) => sum + parseFloat(t.amount), 0) : 0;
    const totalExpense = Array.isArray(transactions) ? transactions.filter(t => t.type === 'gasto' && t.date.slice(0,7) === selectedMonth).reduce((sum, t) => sum + parseFloat(t.amount), 0) : 0;
    const difference = totalIncome - totalExpense;
    const diffText = difference >= 0 ? 'Sobrante' : 'Faltante';
    const diffColor = difference >= 0 ? '#10b981' : '#ef4444';

    // Ingresos del mes en la billetera "Sueldo"
    const sueldoAcc = accounts.find(a => a.name.trim().toLowerCase() === 'sueldo');
    const sueldoIncome = sueldoAcc && Array.isArray(transactions)
        ? transactions.filter(t => t.type === 'ingreso' && t.accId === sueldoAcc.id && t.date.slice(0,7) === selectedMonth).reduce((sum, t) => sum + parseFloat(t.amount), 0)
        : 0;

    const totalBudgetElem = document.getElementById('budgetTotalAmount');
    if (totalBudgetElem) {
        totalBudgetElem.innerHTML = `
            <div style="display: flex; flex-direction: column; align-items: center; gap: 10px; margin-top: 20px; background: #f8fafc; padding: 16px; border-radius: 12px; border: 1px solid #e2e8f0; width: 100%; box-sizing: border-box;">
                <div style="display: flex; justify-content: center; gap: 24px; font-size: 1.05rem; flex-wrap: wrap;">
                    <span style="color: #475569;">Presupuesto Total: <strong style="color: #3b82f6;">${formatCurrency(totalBudget)}</strong></span>
                    <span style="color: #475569;">Gastado Categorías Presupuestadas: <strong style="color: ${totalSpent > totalBudget ? '#ef4444' : '#10b981'};">${formatCurrency(totalSpent)}</strong></span>
                </div>
                <div style="width: 100%; height: 1px; background: #e2e8f0; margin: 4px 0;"></div>
                <div style="display: flex; justify-content: center; gap: 24px; font-size: 1.05rem; flex-wrap: wrap;">
                    <span style="color: #475569;">Ingresos Reales del Mes: <strong style="color: #10b981;">${formatCurrency(totalIncome)}</strong></span>
                    <span style="color: #475569;">Gastos Reales Totales del Mes: <strong style="color: #ef4444;">${formatCurrency(totalExpense)}</strong></span>
                    <span style="color: #1e293b; font-weight: 600;">Diferencia (${diffText}): <span style="color: ${diffColor};">${formatCurrency(Math.abs(difference))}</span></span>
                </div>
                ${sueldoAcc ? `
                <div style="width: 100%; height: 1px; background: #e2e8f0; margin: 4px 0;"></div>
                <div style="display: flex; justify-content: center; gap: 24px; font-size: 1.05rem; flex-wrap: wrap;">
                    <span style="color: #475569;">Ingreso de Sueldo: <strong style="color: #10b981;">${formatCurrency(sueldoIncome)}</strong></span>
                </div>` : ''}
            </div>
        `;
    }
    renderBudgetPieChart();
}

function renderBudgetPieChart() {
    const canvas = document.getElementById('budgetPieChart');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const selectedMonth = document.getElementById('budgetMonthSelect')?.value || new Date().toISOString().slice(0,7);
    const monthly = budgets.filter(b => b.month === selectedMonth);
    if (window.budgetPieChart && typeof window.budgetPieChart.destroy === 'function') window.budgetPieChart.destroy();
    if (monthly.length === 0) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        return;
    }
    const labels = monthly.map(b => {
        const cat = categories.find(c => c.id === b.categoryId);
        return cat ? cat.name : 'Sin categoría';
    });
    const data = monthly.map(b => b.amount);
    const colors = labels.map((_, i) => `hsl(${(i * 360 / Math.max(labels.length,1)) % 360}, 70%, 60%)`);
    const isBar = chartTypes.budget === 'bar';
    window.budgetPieChart = new Chart(ctx, {
        type: isBar ? 'bar' : 'doughnut',
        data: { labels, datasets: [{ label: 'Presupuestado', data, backgroundColor: colors, borderWidth: 0, borderRadius: isBar ? 6 : 0 }] },
        options: {
            indexAxis: isBar ? 'y' : undefined,
            responsive: true,
            plugins: {
                legend: { display: !isBar, position: 'bottom' },
                tooltip: {
                    callbacks: {
                        label: function(context) {
                            const label = context.label || '';
                            const value = context.raw;
                            const total = context.dataset.data.reduce((a,b) => a + b, 0);
                            const percentage = ((value / total) * 100).toFixed(1);
                            return `${label}: ${formatCurrency(value)} (${percentage}%)`;
                        }
                    }
                }
            },
            scales: isBar ? {
                x: { beginAtZero: true, ticks: { callback: (value) => formatCurrency(value) } }
            } : {}
        }
    });
}

function renderGoalsList() {
    const container = document.getElementById('goalsList');
    if (!container) return;
    if (!Array.isArray(goals) || goals.length === 0) {
        container.innerHTML = '<div class="empty-state">Sin metas. Crea una meta de ahorro.</div>';
        return;
    }

    // Capital total automático
    const capitalBTCARS = btcHoldings * currentBTCPriceARS;
    const capitalBilleteras = accounts.reduce((sum, acc) => sum + acc.balance, 0);
    const capitalCedears = Object.keys(cedearHoldings).reduce((sum, key) => {
        const { ticker } = cedearFromKey(key);
        const amount = cedearHoldings[key] || 0;
        const isArg = cedearMeta[key] && cedearMeta[key].type === 'accion_arg';
        if (isArg) {
            return sum + (amount * (cedearPrices[ticker] || 0));
        }
        const priceUSD = cedearPrices[ticker] || 0;
        const ratio = BYMA_RATIOS[ticker] || 1;
        const cedearPriceARS = (priceUSD / ratio) * dolarMEP;
        return sum + (amount * cedearPriceARS);
    }, 0);
    const capitalTotal = capitalBTCARS + capitalBilleteras + capitalCedears;

    container.innerHTML = goals.map(g => {
        // El progreso es el capital total, no el currentAmount manual
        const progress = capitalTotal;
        const percent = Math.min((progress / g.targetAmount) * 100, 100);
        const achieved = progress >= g.targetAmount;
        return `
            <div class="goal-card">
                <div class="goal-info">
                    <div style="display:flex; align-items:center; gap:10px;">
                        ${g.imageUrl ? `<img src="${g.imageUrl}" style="width:40px;height:40px;object-fit:cover;border-radius:12px;">` : `<div style="width:40px;height:40px;background:${g.color};border-radius:12px;"></div>`}
                        <div>
                            <strong>${escapeHtml(g.name)}</strong><br>
                            <span style="font-size:0.75rem;">
                                Capital actual: ${formatCurrency(progress)} de ${formatCurrency(g.targetAmount)}
                            </span><br>
                            <span style="font-size:0.72rem; color:#64748b;">
                                BTC: ${formatCurrency(capitalBTCARS)} | 
                                Billeteras: ${formatCurrency(capitalBilleteras)} | 
                                CEDEARs: ${formatCurrency(capitalCedears)}
                            </span>
                        </div>
                    </div>
                    <div class="budget-progress" style="margin-top:8px;">
                        <div class="budget-progress-bar" style="width: ${percent}%; background:${g.color};"></div>
                    </div>
                    <div style="font-size:0.75rem; margin-top:4px; color:${achieved ? '#10b981' : '#64748b'};">
                        ${achieved ? '🎯 ¡Meta alcanzada!' : `${percent.toFixed(1)}% completado`}
                    </div>
                </div>
                <div>
                    <button class="btn-edit" onclick="editGoal('${g.id}')"><i class="fas fa-pencil-alt"></i></button>
                    <button class="btn-delete" onclick="deleteGoalHandler('${g.id}')"><i class="fas fa-trash"></i></button>
                </div>
            </div>
        `;
    }).join('');
}

// ========== CALENDARIO ==========
let currentCalendarDate = new Date();
function renderCalendar() {
    const year = currentCalendarDate.getFullYear();
    const month = currentCalendarDate.getMonth();
    const firstDay = new Date(year, month, 1);
    const startDay = firstDay.getDay();
    const daysInMonth = new Date(year, month+1, 0).getDate();
    const grid = document.getElementById('calendarGrid');
    if (!grid) return;
    let html = '<div class="calendar-day-header">Dom</div><div class="calendar-day-header">Lun</div><div class="calendar-day-header">Mar</div><div class="calendar-day-header">Mié</div><div class="calendar-day-header">Jue</div><div class="calendar-day-header">Vie</div><div class="calendar-day-header">Sáb</div>';
    for (let i=0; i<startDay; i++) html += '<div class="calendar-day empty"></div>';
    for (let d=1; d<=daysInMonth; d++) {
        const dateStr = `${year}-${String(month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
        const dayTrans = Array.isArray(transactions) ? transactions.filter(t => t.date.split('T')[0] === dateStr) : [];
        let totalInc=0, totalExp=0;
        dayTrans.forEach(t => { if(t.type==='ingreso') totalInc += parseFloat(t.amount); else totalExp += parseFloat(t.amount); });

        let dayContent = `<div class="day-number">${d}</div>`;
        if (totalExp > 0) dayContent += `<div style="font-size:0.7rem; color:#ef4444; font-weight:600;">-${(totalExp).toLocaleString('es-AR', {maximumFractionDigits:0})}</div>`;
        if (totalInc > 0) dayContent += `<div style="font-size:0.7rem; color:#10b981; font-weight:600;">+${(totalInc).toLocaleString('es-AR', {maximumFractionDigits:0})}</div>`;

        html += `<div class="calendar-day" data-date="${dateStr}" style="padding:4px;">${dayContent}</div>`;
    }
    grid.innerHTML = html;
    document.getElementById('calendarMonthYear').innerText = firstDay.toLocaleDateString('es', { month:'long', year:'numeric' });
    document.querySelectorAll('.calendar-day').forEach(el => {
        if (el.dataset.date) el.addEventListener('click', () => showDailyTransactions(el.dataset.date));
    });
}

function showDailyTransactions(date) {
    const dayTrans = Array.isArray(transactions) ? transactions.filter(t => t.date.split('T')[0] === date) : [];
    const container = document.getElementById('dailyTransactions');
    if (!container) return;
    if (dayTrans.length === 0) {
        container.innerHTML = `<h4>${date}</h4><p>Sin transacciones este día.</p>`;
        return;
    }
    let totalInc=0, totalExp=0;
    dayTrans.forEach(t => { if(t.type==='ingreso') totalInc+=t.amount; else totalExp+=t.amount; });
    const balance = totalInc - totalExp;
    container.innerHTML = `
        <h4>${date}</h4>
        <div style="display:flex; gap:16px;">
            <span style="color:#10b981;">Ingresos: ${formatCurrency(totalInc)}</span>
            <span style="color:#ef4444;">Gastos: ${formatCurrency(totalExp)}</span>
            <span style="color:#f59e0b;">Balance: ${formatCurrency(balance)}</span>
        </div>
        <div class="transactions-list">${dayTrans.map(t => `<div class="transaction-item"><div>${escapeHtml(t.note)||'Sin desc'}</div><div>${formatCurrency(t.amount)}</div></div>`).join('')}</div>
    `;
}

// ========== REPORTE DE GASTOS con filtro y presupuesto ==========
let currentExpensePercentData = [];
let categoryDetailPeriod = 'month';
let discountPeriod = 'month';

function getDateRange(period) {
    const now = new Date();
    if (period === 'day') {
        const today = now.toISOString().slice(0, 10);
        return t => t.date.slice(0, 10) === today;
    }
    if (period === 'week') {
        const dow = now.getDay();
        const start = new Date(now); start.setDate(now.getDate() - dow); start.setHours(0,0,0,0);
        const end   = new Date(start); end.setDate(start.getDate() + 6); end.setHours(23,59,59,999);
        return t => { const d = new Date(t.date + 'T00:00:00'); return d >= start && d <= end; };
    }
    // month
    const currentMonth = now.toISOString().slice(0, 7);
    return t => t.date.slice(0, 7) === currentMonth;
}

function renderCategoryDetail(period) {
    categoryDetailPeriod = period;

    // Resaltar botón activo
    ['Day','Week','Month'].forEach(p => {
        const btn = document.getElementById(`catDetailBtn${p}`);
        if (!btn) return;
        const active = (p.toLowerCase() === period) || (period === 'month' && p === 'Month') || (period === 'week' && p === 'Week') || (period === 'day' && p === 'Day');
        btn.style.background = active ? '#3b82f6' : '';
        btn.style.color      = active ? 'white'   : '';
    });

    const accountFilter = document.getElementById('expenseAccountFilter')?.value || 'all';
    const inRange = getDateRange(period);

    let gastos = (Array.isArray(transactions) ? transactions : []).filter(t =>
        t.type === 'gasto' &&
        inRange(t) &&
        (accountFilter === 'all' || t.accId === accountFilter)
    );

    const total = gastos.reduce((s, t) => s + parseFloat(t.amount), 0);
    const byCat = {};
    gastos.forEach(t => {
        const name = getCategoryName(t.catId);
        byCat[name] = (byCat[name] || 0) + parseFloat(t.amount);
    });

    const currentMonth = new Date().toISOString().slice(0, 7);
    const monthlyBudgets = budgets.filter(b => b.month === currentMonth);

    const data = Object.entries(byCat).map(([name, amount]) => {
        const cat = categories.find(c => c.name === name || getCategoryName(c.id) === name);
        const budget = monthlyBudgets.find(b => b.categoryId === cat?.id);
        const budgetAmt = budget ? budget.amount : 0;
        return { category: name, amount, percentage: total > 0 ? (amount / total) * 100 : 0, budget: budgetAmt, withinBudget: budgetAmt === 0 || amount <= budgetAmt };
    });
    data.sort((a, b) => b.amount - a.amount);

    const tbody = document.getElementById('expensePercentBody');
    if (!tbody) return;
    if (!data.length) { tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:#94a3b8;">Sin gastos en este período</td></tr>'; return; }

    tbody.innerHTML = data.map(item => {
        const cat = categories.find(c => c.name === item.category || getCategoryName(c.id) === item.category);
        const img = cat?.imageUrl ? `<img src="${cat.imageUrl}" style="width:22px;height:22px;border-radius:5px;vertical-align:middle;margin-right:6px;">` : '';
        const statusColor = item.budget === 0 ? '#64748b' : item.withinBudget ? '#10b981' : '#ef4444';
        const statusText  = item.budget === 0 ? '—' : item.withinBudget ? '✅ Dentro' : '❌ Excedido';
        return `<tr>
            <td>${img}${escapeHtml(item.category)}</td>
            <td>${formatCurrency(item.amount)}</td>
            <td><strong>${item.percentage.toFixed(1)}%</strong></td>
            <td>${item.budget > 0 ? formatCurrency(item.budget) : 'Sin presupuesto'}</td>
            <td style="color:${statusColor};font-weight:600;">${statusText}</td>
        </tr>`;
    }).join('') +
    `<tr style="font-weight:700;background:#f8fafc;"><td>Total</td><td>${formatCurrency(total)}</td><td>100%</td><td></td><td></td></tr>`;
}

function renderDiscountsSection(period) {
    discountPeriod = period;

    // Resaltar botón activo
    ['Day','Week','Month'].forEach(p => {
        const btn = document.getElementById(`discountBtn${p}`);
        if (!btn) return;
        btn.style.background = p.toLowerCase() === period ? '#10b981' : '';
        btn.style.color      = p.toLowerCase() === period ? 'white'   : '';
    });

    const inRange = getDateRange(period);
    const accountFilter = document.getElementById('expenseAccountFilter')?.value || 'all';

    const withDiscount = (Array.isArray(transactions) ? transactions : []).filter(t =>
        t.type === 'gasto' &&
        t.discount &&
        (t.discountPercent > 0 || t.discountFixed > 0) &&
        inRange(t) &&
        (accountFilter === 'all' || t.accId === accountFilter)
    );

    const totalSaved  = withDiscount.reduce((s, t) => s + (parseFloat(t.originalAmount || t.amount) - parseFloat(t.amount)), 0);
    const totalSpent  = withDiscount.reduce((s, t) => s + parseFloat(t.amount), 0);
    const totalOrig   = withDiscount.reduce((s, t) => s + parseFloat(t.originalAmount || t.amount), 0);
    const avgPct      = totalOrig > 0 ? (totalSaved / totalOrig) * 100 : 0;

    // Summary cards
    const summaryEl = document.getElementById('discountSummary');
    if (summaryEl) {
        summaryEl.innerHTML = `
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px;margin-bottom:4px;">
            <div style="background:#d1fae5;border-radius:12px;padding:14px;text-align:center;">
                <div style="font-size:1.4rem;font-weight:700;color:#065f46;">${formatCurrency(totalSaved)}</div>
                <div style="font-size:0.75rem;color:#047857;margin-top:2px;">Total ahorrado</div>
            </div>
            <div style="background:#eff6ff;border-radius:12px;padding:14px;text-align:center;">
                <div style="font-size:1.4rem;font-weight:700;color:#1e40af;">${withDiscount.length}</div>
                <div style="font-size:0.75rem;color:#3b82f6;margin-top:2px;">Transacciones con descuento</div>
            </div>
            <div style="background:#fef3c7;border-radius:12px;padding:14px;text-align:center;">
                <div style="font-size:1.4rem;font-weight:700;color:#92400e;">${avgPct.toFixed(1)}%</div>
                <div style="font-size:0.75rem;color:#b45309;margin-top:2px;">Ahorro promedio</div>
            </div>
        </div>`;
    }

    // Chart — ahorrado por día
    const byDate = {};
    withDiscount.forEach(t => {
        const key = t.date.slice(0, 10);
        byDate[key] = (byDate[key] || 0) + (parseFloat(t.originalAmount || t.amount) - parseFloat(t.amount));
    });
    const chartLabels = Object.keys(byDate).sort();
    const chartData   = chartLabels.map(d => byDate[d]);

    const ctx = document.getElementById('discountChart')?.getContext('2d');
    if (ctx) {
        if (window.discountChartInstance) window.discountChartInstance.destroy();
        if (chartLabels.length) {
            window.discountChartInstance = new Chart(ctx, {
                type: 'bar',
                data: {
                    labels: chartLabels.map(d => new Date(d + 'T00:00:00').toLocaleDateString('es-AR', { day:'numeric', month:'short' })),
                    datasets: [{ label: 'Ahorrado', data: chartData, backgroundColor: '#10b981', borderRadius: 5 }]
                },
                options: {
                    responsive: true, maintainAspectRatio: true,
                    plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => formatCurrency(ctx.raw) } } },
                    scales: { y: { beginAtZero: true, ticks: { callback: v => formatCurrency(v) } } }
                }
            });
        }
    }

    // History list
    const histEl = document.getElementById('discountHistoryList');
    if (histEl) {
        if (!withDiscount.length) {
            histEl.innerHTML = '<div class="empty-state">Sin reintegros/descuentos en este período</div>';
            return;
        }
        const sorted = [...withDiscount].sort((a, b) => b.date.localeCompare(a.date));
        histEl.innerHTML = sorted.map(t => {
            const saved   = parseFloat(t.originalAmount || t.amount) - parseFloat(t.amount);
            const pctDisc = t.discountPercent > 0 ? `${t.discountPercent}%` : '';
            const fixDisc = t.discountFixed  > 0 ? formatCurrency(t.discountFixed) : '';
            const discLabel = [pctDisc, fixDisc].filter(Boolean).join(' + ');
            return `
            <div class="transaction-item" style="border-left:3px solid #10b981;">
                <div class="transaction-info">
                    <div class="transaction-icon" style="background:#d1fae5;color:#065f46;"><i class="fas fa-tag"></i></div>
                    <div class="transaction-details">
                        <div class="transaction-description">${escapeHtml(t.note) || getCategoryName(t.catId)}</div>
                        <div class="transaction-meta">${formatDate(t.date)} · ${getCategoryName(t.catId)} · Desc: ${discLabel}</div>
                    </div>
                </div>
                <div style="text-align:right;">
                    <div style="color:#10b981;font-weight:700;">+ ${formatCurrency(saved)}</div>
                    <div style="font-size:0.72rem;color:#94a3b8;text-decoration:line-through;">${formatCurrency(parseFloat(t.originalAmount || t.amount))}</div>
                </div>
            </div>`;
        }).join('');
    }
}

function getWeekNumber(dateStr) {
    const date = new Date(dateStr + 'T00:00:00');
    const firstDayOfYear = new Date(date.getFullYear(), 0, 1);
    const pastDaysOfYear = (date - firstDayOfYear) / 86400000;
    return Math.ceil((pastDaysOfYear + firstDayOfYear.getDay() + 1) / 7);
}

function renderExpenseReport() {
    const reportType = document.getElementById('expenseReportType')?.value || 'category';
    const month = document.getElementById('expenseReportMonth')?.value;
    const day = document.getElementById('expenseReportDay')?.value;
    const accountFilter = document.getElementById('expenseAccountFilter')?.value || 'all';

    let filtered = Array.isArray(transactions) ? [...transactions] : [];
    if (month) filtered = filtered.filter(t => t.date.slice(0,7) === month);
    if (day) filtered = filtered.filter(t => t.date === day);
    if (accountFilter && accountFilter !== 'all') filtered = filtered.filter(t => t.accId === accountFilter);
    const gastos = filtered.filter(t => t.type === 'gasto');

    // Manejar vistas por período (daily, weekly, monthly)
    if (expenseChartPeriod === 'daily') {
        const dailyData = {};
        gastos.forEach(t => {
            const dateKey = t.date;
            dailyData[dateKey] = (dailyData[dateKey] || 0) + parseFloat(t.amount);
        });
        const labels = Object.keys(dailyData).sort();
        const data = labels.map(d => dailyData[d]);
        const ctx = document.getElementById('expenseReportChart')?.getContext('2d');
        if (ctx) {
            if (window.expenseChartInstance) window.expenseChartInstance.destroy();
            window.expenseChartInstance = new Chart(ctx, {
                type: 'bar',
                data: { labels: labels.map(d => new Date(d).toLocaleDateString('es-AR')), datasets: [{ label: 'Gastos Diarios', data, backgroundColor: '#ef4444', borderRadius: 4 }] },
                options: { responsive: true, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { callback: (v) => formatCurrency(v) } } } }
            });
        }
        let html = '<table class="transactions-table"><thead><tr><th>Fecha</th><th>Total Gastos</th></tr></thead><tbody>';
        labels.forEach(label => {
            html += `<tr><td>${formatDate(label)}</td><td>${formatCurrency(dailyData[label])}</td></tr>`;
        });
        html += '</tbody></table>';
        document.getElementById('expenseReportDetails').innerHTML = html;
        const percentBody = document.getElementById('expensePercentBody');
        if (percentBody) percentBody.innerHTML = '<tr><td colspan="5">Vista Diaria - no aplica análisis por categoría</td></tr>';
    } else if (expenseChartPeriod === 'weekly') {
        const weeklyData = {};
        gastos.forEach(t => {
            const weekNum = getWeekNumber(t.date);
            const year = new Date(t.date).getFullYear();
            const weekKey = `${year}-W${weekNum}`;
            weeklyData[weekKey] = (weeklyData[weekKey] || 0) + parseFloat(t.amount);
        });
        const labels = Object.keys(weeklyData).sort();
        const data = labels.map(w => weeklyData[w]);
        const ctx = document.getElementById('expenseReportChart')?.getContext('2d');
        if (ctx) {
            if (window.expenseChartInstance) window.expenseChartInstance.destroy();
            window.expenseChartInstance = new Chart(ctx, {
                type: 'bar',
                data: { labels, datasets: [{ label: 'Gastos Semanales', data, backgroundColor: '#f59e0b', borderRadius: 4 }] },
                options: { responsive: true, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { callback: (v) => formatCurrency(v) } } } }
            });
        }
        let html = '<table class="transactions-table"><thead><tr><th>Semana</th><th>Total Gastos</th></tr></thead><tbody>';
        labels.forEach(label => {
            html += `<tr><td>${label}</td><td>${formatCurrency(weeklyData[label])}</td></tr>`;
        });
        html += '</tbody></table>';
        document.getElementById('expenseReportDetails').innerHTML = html;
        const percentBody = document.getElementById('expensePercentBody');
        if (percentBody) percentBody.innerHTML = '<tr><td colspan="5">Vista Semanal - no aplica análisis por categoría</td></tr>';
    } else if (reportType === 'category') {
        const byCat = {};
        gastos.forEach(t => {
            const catName = getCategoryName(t.catId);
            byCat[catName] = (byCat[catName] || 0) + parseFloat(t.amount);
        });
        const labels = Object.keys(byCat);
        const data = Object.values(byCat);
        const total = data.reduce((a,b)=>a+b,0);
        const currentMonth = month || new Date().toISOString().slice(0,7);
        const monthlyBudgets = budgets.filter(b => b.month === currentMonth);

        // Obtener saldo de la billetera seleccionada para calcular porcentaje
        let walletBalance = 0;
        if (accountFilter && accountFilter !== 'all') {
            const selectedAccount = accounts.find(a => a.id === accountFilter);
            walletBalance = selectedAccount ? selectedAccount.balance : 0;
        } else {
            walletBalance = accounts.reduce((sum, a) => sum + a.balance, 0);
        }

        currentExpensePercentData = labels.map((label, idx) => {
            const cat = categories.find(c => c.name === label);
            const budget = monthlyBudgets.find(b => b.categoryId === cat?.id);
            const budgetAmount = budget ? budget.amount : 0;
            const spent = data[idx];
            const within = spent <= budgetAmount;
            return {
                category: label,
                amount: spent,
                percentage: walletBalance > 0 ? (spent / walletBalance) * 100 : 0,
                budget: budgetAmount,
                withinBudget: within
            };
        });
        
        const ctx = document.getElementById('expenseReportChart')?.getContext('2d');
        if (ctx) {
            if (window.expenseChartInstance) window.expenseChartInstance.destroy();
            const colors = labels.map((_, i) => `hsl(${(i * 360 / Math.max(labels.length,1)) % 360}, 70%, 60%)`);
            const isBar = chartTypes.expenseReport === 'bar';
            window.expenseChartInstance = new Chart(ctx, {
                type: isBar ? 'bar' : 'doughnut',
                data: { labels, datasets: [{ label: 'Monto', data, backgroundColor: colors, borderWidth: 0, borderRadius: isBar ? 6 : 0 }] },
                options: {
                    indexAxis: isBar ? 'y' : undefined,
                    responsive: true,
                    plugins: {
                        legend: { display: !isBar, position: 'bottom' },
                        tooltip: {
                            callbacks: {
                                label: function(context) {
                                    const label = context.label || '';
                                    const value = context.raw;
                                    const total = context.dataset.data.reduce((a,b) => a + b, 0);
                                    const percentage = ((value / total) * 100).toFixed(1);
                                    return `${label}: ${formatCurrency(value)} (${percentage}%)`;
                                }
                            }
                        }
                    },
                    scales: isBar ? {
                        x: { beginAtZero: true, ticks: { callback: (value) => formatCurrency(value) } }
                    } : {}
                }
            });
        }
        
        let html = '<table class="transactions-table"><thead><tr><th>Categoría</th><th>Monto</th><th>Porcentaje</th><th>Presupuesto</th><th>Estado</th></tr></thead><tbody>';
        for (const item of currentExpensePercentData) {
            const cat = categories.find(c => c.name === item.category);
            const catImg = cat ? (cat.imageUrl || '') : '';
            const statusIcon = item.withinBudget ? '✅' : '❌';
            const statusColor = item.withinBudget ? 'green' : 'red';
            html += `<tr>
                        <td style="display:flex; align-items:center; gap:8px;">${catImg ? `<img src="${catImg}" style="width:24px;height:24px;border-radius:6px;">` : ''} ${escapeHtml(item.category)}</td>
                        <td>${formatCurrency(item.amount)}</td>
                        <td>${item.percentage.toFixed(1)}%</td>
                        <td>${item.budget > 0 ? formatCurrency(item.budget) : 'Sin presupuesto'}</td>
                        <td style="color:${statusColor}; font-weight:bold;">${statusIcon} ${item.withinBudget ? 'Dentro' : 'Excedido'}</td>
                     </tr>`;
        }
        html += `<tr style="font-weight:bold;"><td>Total</td><td colspan="1">${formatCurrency(total)}</td><td>100%</td><td></td><td></td></tr></tbody></table>`;
        document.getElementById('expenseReportDetails').innerHTML = html;
        renderExpensePercentTable(currentExpensePercentData);
    } else {
        const monthlyData = {};
        gastos.forEach(t => {
            const monthKey = new Date(t.date + 'T00:00:00').toLocaleDateString('es-AR', { month: 'short', year: 'numeric' });
            monthlyData[monthKey] = (monthlyData[monthKey] || 0) + parseFloat(t.amount);
        });
        const labels = Object.keys(monthlyData);
        const data = Object.values(monthlyData);
        const ctx = document.getElementById('expenseReportChart')?.getContext('2d');
        if (ctx) {
            if (window.expenseChartInstance) window.expenseChartInstance.destroy();
            window.expenseChartInstance = new Chart(ctx, {
                type: 'line',
                data: { labels, datasets: [{ label: 'Gastos', data, backgroundColor: '#ef4444', borderColor: '#ef4444', fill: false, tension: 0.3 }] },
                options: { responsive: true, plugins: { tooltip: { callbacks: { label: (ctx) => formatCurrency(ctx.raw) } } } }
            });
        }
        let html = '<table class="transactions-table"><thead><tr><th>Mes</th><th>Total Gastos</th></tr></thead><tbody>';
        for (let i=0; i<labels.length; i++) {
            html += `<tr><td>${labels[i]}</td><td>${formatCurrency(data[i])}</td></tr>`;
        }
        html += '</tbody></table>';
        document.getElementById('expenseReportDetails').innerHTML = html;
        const percentBody = document.getElementById('expensePercentBody');
        if (percentBody) percentBody.innerHTML = '<tr><td colspan="5">Selecciona "Por Categoría" para ver porcentajes y presupuesto</td></tr>';
    }
    
    const historyContainer = document.getElementById('expenseHistoryList');
    if (historyContainer) {
        const sortedGastos = [...gastos].sort((a,b) => new Date(b.date) - new Date(a.date));
        if (sortedGastos.length === 0) {
            historyContainer.innerHTML = '<div class="empty-state">No hay gastos registrados</div>';
        } else {
            historyContainer.innerHTML = sortedGastos.map(t => `
                <div class="transaction-item">
                    <div class="transaction-info">
                        <div class="transaction-icon gasto"><i class="fas fa-arrow-up"></i></div>
                        <div class="transaction-details">
                            <div class="transaction-description">${escapeHtml(t.note) || 'Gasto'}</div>
                            <div class="transaction-meta">${formatDate(t.date)} • ${getCategoryName(t.catId)} • ${getAccountName(t.accId)}</div>
                        </div>
                    </div>
                    <div class="transaction-amount gasto">- ${formatCurrency(t.amount)}</div>
                </div>
            `).join('');
        }
    }
}

function renderExpensePercentTable(data) {
    const tbody = document.getElementById('expensePercentBody');
    if (!tbody) return;
    if (!data || data.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5">No hay datos</td></tr>';
        return;
    }
    tbody.innerHTML = data.map(item => `
        <tr>
            <td>${escapeHtml(item.category)}</td>
            <td>${formatCurrency(item.amount)}</td>
            <td>${item.percentage.toFixed(1)}%</td>
            <td>${item.budget > 0 ? formatCurrency(item.budget) : 'Sin presupuesto'}</td>
            <td style="color:${item.withinBudget ? 'green' : 'red'}; font-weight:bold;">${item.withinBudget ? '✅ Dentro' : '❌ Excedido'}</td>
        </tr>
    `).join('');
}

function sortExpensePercent(order) {
    if (!currentExpensePercentData.length) return;
    const sorted = [...currentExpensePercentData];
    if (order === 'asc') sorted.sort((a,b) => a.percentage - b.percentage);
    else sorted.sort((a,b) => b.percentage - a.percentage);
    renderExpensePercentTable(sorted);
}

// ========== COMPARTIR WALLET ==========
async function generateShareCode() {
    if (!firebaseEnabled || !currentUser) { showToast("Debés iniciar sesión para compartir", "error"); return; }
    const code = Math.random().toString(36).substring(2, 10).toUpperCase();
    try {
        await setDoc(doc(db, 'shareCodes', code), { ownerId: currentUser.uid, createdAt: new Date().toISOString() });
        // Mostrar en modal con botón copiar
        const display = document.getElementById('shareCodeDisplay');
        if (display) display.textContent = code;
        openModal('shareCodeModal');
    } catch(e) {
        console.error(e);
        // Si Firestore está bloqueado, mostrar igual el código con advertencia
        const display = document.getElementById('shareCodeDisplay');
        if (display) display.textContent = code;
        openModal('shareCodeModal');
        showToast('Advertencia: no se pudo guardar en la nube (bloqueado por extensión)', 'error');
    }
}

async function joinWithCode(code) {
    if (!firebaseEnabled || !currentUser) { showToast("Iniciá sesión primero", "error"); return; }
    const clean = code.trim().toUpperCase();
    if (!clean) return;
    try {
        showToast('Buscando código…', 'success');
        const codeDoc = await getDoc(doc(db, 'shareCodes', clean));
        if (!codeDoc.exists()) { showToast("Código inválido o expirado", "error"); return; }
        const ownerId = codeDoc.data().ownerId;
        const ownerDoc = await getDoc(doc(db, 'users', ownerId));
        if (!ownerDoc.exists()) { showToast("No se encontró la wallet", "error"); return; }
        
        // Guardar la vinculación en localStorage
        localStorage.setItem('shared_wallet_owner_id', ownerId);
        localStorage.setItem('active_share_code', clean);
        
        // Guardar la vinculación en nuestro propio perfil de la nube
        try {
            const myDocRef = doc(db, 'users', currentUser.uid);
            await setDoc(myDocRef, {
                sharedWalletOwnerId: ownerId,
                activeShareCode: clean
            }, { merge: true });
        } catch(err) {
            console.error("Error al guardar preferencia de wallet compartida:", err);
        }
        
        // Configurar el listener de tiempo real y actualizar interfaz
        updateLeaveWalletBtnVisibility();
        setupWalletListener();
        
        showToast("✅ Te has unido a la wallet en tiempo real", "success");
    } catch(e) {
        console.error(e);
        showToast("Error al unirse. Verificá que no tenés un bloqueador de anuncios activo.", "error");
    }
}

// ========== BACKUP GOOGLE SHEETS ==========

async function backupToGoogleSheets() {
    if (!firebaseEnabled) { showToast('Firebase no configurado', 'error'); return; }
    if (!currentUser) { showToast('Iniciá sesión primero', 'error'); return; }

    showToast('Conectando con Google Sheets…', 'success');

    // Pedir permiso de Sheets al usuario (popup breve si ya está logueado)
    let token;
    try {
        const sheetsProvider = new GoogleAuthProvider();
        sheetsProvider.addScope('https://www.googleapis.com/auth/spreadsheets');
        sheetsProvider.addScope('https://www.googleapis.com/auth/drive.file');
        // Si el popup queda bloqueado (ad-blocker/bloqueador de popups) signInWithPopup
        // puede quedar colgado sin resolver ni rechazar nunca, dejando el botón "muerto".
        // Le ponemos un límite de tiempo para siempre darle una respuesta al usuario.
        const popupTimeout = new Promise((_, reject) =>
            setTimeout(() => reject(new Error('popup-timeout')), 20000)
        );
        const result = await Promise.race([signInWithPopup(auth, sheetsProvider), popupTimeout]);
        const credential = GoogleAuthProvider.credentialFromResult(result);
        token = credential?.accessToken;
        if (!token) throw new Error('sin-token');
    } catch (e) {
        console.error('Error al pedir permiso de Google Sheets:', e);
        const msg = e?.message === 'popup-timeout'
            ? 'No se pudo abrir la ventana de Google. Verificá que no tenés un bloqueador de anuncios/popups activo.'
            : 'No se pudo obtener permiso para Google Sheets';
        showToast(msg, 'error');
        return;
    }

    const SHEETS_API = 'https://sheets.googleapis.com/v4/spreadsheets';
    const headers = { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' };
    const now = new Date().toLocaleString('es-AR');

    // ── Preparar datos de cada pestaña ──────────────────────

    const txData = [
        ['Fecha', 'Tipo', 'Categoría', 'Cuenta', 'Monto', 'Monto Original', 'Nota', 'Descuento %', 'Descuento $'],
        ...transactions
            .slice()
            .sort((a, b) => b.date.localeCompare(a.date))
            .map(t => [
                formatDate(t.date),
                t.type === 'ingreso' ? 'Ingreso' : 'Gasto',
                getCategoryName(t.catId),
                accounts.find(a => a.id === t.accId)?.name || '',
                t.amount,
                t.originalAmount || t.amount,
                t.note || '',
                t.discountPercent || 0,
                t.discountFixed || 0,
            ])
    ];

    const accData = [
        ['Nombre', 'Balance'],
        ...accounts.map(a => [
            a.name,
            transactions.filter(t => t.accId === a.id).reduce((s, t) =>
                t.type === 'ingreso' ? s + t.amount : s - t.amount, 0)
        ])
    ];

    const catData = [
        ['Nombre', 'Categoría padre', 'Color'],
        ...categories.map(c => [
            c.name,
            c.parentId ? (categories.find(p => p.id === c.parentId)?.name || '') : '',
            c.color
        ])
    ];

    const budData = [
        ['Categoría', 'Mes', 'Límite', 'Gastado', 'Disponible'],
        ...budgets.map(b => {
            const cat = categories.find(c => c.id === b.categoryId);
            const spent = transactions
                .filter(t => t.catId === b.categoryId && t.type === 'gasto' && t.date.slice(0,7) === b.month)
                .reduce((s, t) => s + t.amount, 0);
            return [cat?.name || '', b.month, b.amount, spent, b.amount - spent];
        })
    ];

    const goalsData = [
        ['Meta', 'Objetivo', 'Ahorrado', 'Progreso %'],
        ...goals.map(g => [
            g.name,
            g.targetAmount,
            g.currentAmount,
            Math.round((g.currentAmount / g.targetAmount) * 100)
        ])
    ];

    const resumenData = [
        ['Resumen', ''],
        ['Generado', now],
        ['', ''],
        ['Total transacciones', transactions.length],
        ['Ingresos totales', transactions.filter(t=>t.type==='ingreso').reduce((s,t)=>s+t.amount,0)],
        ['Gastos totales', transactions.filter(t=>t.type==='gasto').reduce((s,t)=>s+t.amount,0)],
        ['Balance neto', transactions.reduce((s,t)=>t.type==='ingreso'?s+t.amount:s-t.amount,0)],
        ['', ''],
        ['Total cuentas', accounts.length],
        ['Total categorías', categories.length],
        ['Total presupuestos', budgets.length],
        ['Total metas', goals.length],
    ];

    // ── Crear o reutilizar spreadsheet ──────────────────────

    let spreadsheetId = localStorage.getItem('sheets_backup_id');

    if (spreadsheetId) {
        // Verificar que siga existiendo
        try {
            const check = await fetch(`${SHEETS_API}/${spreadsheetId}?fields=spreadsheetId`, { headers });
            if (!check.ok) spreadsheetId = null;
        } catch { spreadsheetId = null; }
    }

    if (!spreadsheetId) {
        try {
            const res = await fetch(SHEETS_API, {
                method: 'POST', headers,
                body: JSON.stringify({
                    properties: { title: 'WallWT Family – Backup' },
                    sheets: [
                        { properties: { title: 'Resumen',       sheetId: 0 } },
                        { properties: { title: 'Transacciones', sheetId: 1 } },
                        { properties: { title: 'Cuentas',       sheetId: 2 } },
                        { properties: { title: 'Categorías',    sheetId: 3 } },
                        { properties: { title: 'Presupuestos',  sheetId: 4 } },
                        { properties: { title: 'Metas',         sheetId: 5 } },
                    ]
                })
            });
            if (!res.ok) throw new Error(await res.text());
            const created = await res.json();
            spreadsheetId = created.spreadsheetId;
            localStorage.setItem('sheets_backup_id', spreadsheetId);
        } catch (e) {
            console.error(e);
            showToast('No se pudo crear el spreadsheet', 'error');
            return;
        }
    }

    // ── Limpiar y escribir datos ────────────────────────────

    try {
        // Limpiar primero
        await fetch(`${SHEETS_API}/${spreadsheetId}/values:batchClear`, {
            method: 'POST', headers,
            body: JSON.stringify({ ranges: ['Resumen', 'Transacciones', 'Cuentas', 'Categorías', 'Presupuestos', 'Metas'] })
        });

        // Escribir todo de una vez
        const writeRes = await fetch(`${SHEETS_API}/${spreadsheetId}/values:batchUpdate`, {
            method: 'POST', headers,
            body: JSON.stringify({
                valueInputOption: 'USER_ENTERED',
                data: [
                    { range: 'Resumen!A1',       values: resumenData },
                    { range: 'Transacciones!A1', values: txData },
                    { range: 'Cuentas!A1',       values: accData },
                    { range: 'Categorías!A1',    values: catData },
                    { range: 'Presupuestos!A1',  values: budData },
                    { range: 'Metas!A1',         values: goalsData },
                ]
            })
        });

        if (!writeRes.ok) throw new Error(await writeRes.text());

        const url = `https://docs.google.com/spreadsheets/d/${spreadsheetId}`;
        localStorage.setItem('sheets_backup_url', url);
        showToast('✅ Backup guardado en Google Sheets', 'success');
        window.open(url, '_blank');

    } catch (e) {
        console.error(e);
        showToast('Error al escribir en Google Sheets', 'error');
    }
}

// ========== LOGIN GOOGLE ==========
async function loginWithGoogle() {
    if (!firebaseEnabled) { showToast("Firebase no configurado", "error"); return; }
    try {
        await signInWithPopup(auth, googleProvider);
        // El resto del flujo de login se maneja automáticamente en onAuthStateChanged
    } catch(e) { showToast("Error en login", "error"); console.error(e); }
}

async function logout() {
    if (!firebaseEnabled) return;
    await signOut(auth);
    currentUser = null;
    syncEnabled = false;
    
    if (unsubscribeWalletListener) {
        unsubscribeWalletListener();
        unsubscribeWalletListener = null;
    }
    
    localStorage.removeItem('shared_wallet_owner_id');
    localStorage.removeItem('active_share_code');
    updateLeaveWalletBtnVisibility();
    
    const userNameSpan = document.getElementById('userName');
    const loginBtn = document.getElementById('loginGoogleBtn');
    const logoutBtn = document.getElementById('logoutBtn');
    if (userNameSpan) userNameSpan.innerText = '';
    if (loginBtn) loginBtn.style.display = 'flex';
    if (logoutBtn) logoutBtn.style.display = 'none';
    
    initializeData();
    refreshAllViews();
    showToast("Sesión cerrada", "success");
}

// ========== UTILIDADES ==========
function formatCurrency(value) {
    return new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', minimumFractionDigits: 2 }).format(value);
}
function formatDate(dateString) {
    // Las fechas "solo fecha" (YYYY-MM-DD) las interpreta como UTC si se las pasamos
    // directo a new Date(), y al convertir a hora local (Argentina, UTC-3) se corren
    // un día para atrás. Forzamos que se interpreten en hora LOCAL agregando horario.
    const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(dateString);
    const d = isDateOnly ? new Date(dateString + 'T00:00:00') : new Date(dateString);
    return d.toLocaleDateString('es-AR');
}
function getDueDateInfo(dueDate, isPaid) {
    const today = new Date(new Date().toISOString().slice(0,10) + 'T00:00:00');
    const due = new Date(dueDate.slice(0,10) + 'T00:00:00');
    const diffDays = Math.round((due - today) / 86400000);
    if (diffDays >= 0) {
        return { color: '#10b981', label: diffDays === 0 ? 'vence hoy' : `faltan ${diffDays} día${diffDays === 1 ? '' : 's'}` };
    }
    if (isPaid) return { color: '#10b981', label: 'pagado' };
    const overdue = Math.abs(diffDays);
    return { color: '#ef4444', label: `${overdue} día${overdue === 1 ? '' : 's'} de atraso` };
}
function escapeHtml(text) { if (!text) return ''; const div = document.createElement('div'); div.textContent = text; return div.innerHTML; }
function formatPriceVariation(currentPrice, prevPrice) {
    if (!prevPrice || prevPrice === 0) return '';
    const change = currentPrice - prevPrice;
    const percent = (change / prevPrice * 100).toFixed(2);
    const icon = change >= 0 ? '📈' : '📉';
    const color = change >= 0 ? '#10b981' : '#ef4444';
    return `<div style="font-size:0.75rem; color:${color}; margin-top:4px;">${icon} ${change >= 0 ? '+' : ''}${percent}%</div>`;
}
function showToast(msg, type='success') { const toast = document.getElementById('toast'); if (toast) { toast.textContent = msg; toast.style.background = type === 'success' ? '#10b981' : '#ef4444'; toast.classList.add('show'); setTimeout(() => toast.classList.remove('show'), 3000); } }

function buildCategoryOptions(selectedVal, includeAll) {
    const parents = categories.filter(c => !c.parentId);
    let html = includeAll ? '<option value="all">Todas las categorías</option>' : '';
    parents.forEach(p => {
        const subs = categories.filter(c => c.parentId === p.id);
        if (subs.length) {
            html += `<optgroup label="${escapeHtml(p.name)}">`;
            html += `<option value="${p.id}" ${selectedVal === p.id ? 'selected' : ''}>${escapeHtml(p.name)}</option>`;
            subs.forEach(s => {
                html += `<option value="${s.id}" ${selectedVal === s.id ? 'selected' : ''}>↳ ${escapeHtml(s.name)}</option>`;
            });
            html += '</optgroup>';
        } else {
            html += `<option value="${p.id}" ${selectedVal === p.id ? 'selected' : ''}>${escapeHtml(p.name)}</option>`;
        }
    });
    return html;
}

// Filtra las <option> de un <select> de categorías según lo que se escribe en
// el input de búsqueda asociado. Funciona igual en el picker nativo de
// escritorio y de celular, porque ambos respetan option.hidden.
function setupCategorySearch(searchInputId, selectId) {
    const input = document.getElementById(searchInputId);
    const select = document.getElementById(selectId);
    if (!input || !select) return;
    input.addEventListener('input', () => {
        const q = input.value.trim().toLowerCase();
        Array.from(select.options).forEach(opt => {
            opt.hidden = q !== '' && !opt.textContent.toLowerCase().includes(q);
        });
        Array.from(select.querySelectorAll('optgroup')).forEach(og => {
            const anyVisible = Array.from(og.querySelectorAll('option')).some(o => !o.hidden);
            og.hidden = !anyVisible;
        });
    });
}

function updateFilters() {
    const accSelect = document.getElementById('filterAccount');
    if (accSelect) { const val = accSelect.value; accSelect.innerHTML = '<option value="all">Todas las billeteras</option>' + accounts.map(a => `<option value="${a.id}" ${val===a.id ? 'selected' : ''}>${escapeHtml(a.name)}</option>`).join(''); }
    const catSelect = document.getElementById('filterCategory');
    if (catSelect) { const val = catSelect.value; catSelect.innerHTML = buildCategoryOptions(val, true); }
    const catFormSelect = document.getElementById('categoryId');
    if (catFormSelect) { const val = catFormSelect.value; catFormSelect.innerHTML = buildCategoryOptions(val, false); }
    const accFormSelect = document.getElementById('accId');
    if (accFormSelect) { const val = accFormSelect.value; accFormSelect.innerHTML = accounts.map(a => `<option value="${a.id}" ${val===a.id ? 'selected' : ''}>${escapeHtml(a.name)}</option>`).join(''); }
    const destAccFormSelect = document.getElementById('destAccId');
    if (destAccFormSelect) { const val = destAccFormSelect.value; destAccFormSelect.innerHTML = accounts.map(a => `<option value="${a.id}" ${val===a.id ? 'selected' : ''}>${escapeHtml(a.name)}</option>`).join(''); }
    const budgetCatSelect = document.getElementById('budgetCategoryId');
    if (budgetCatSelect) { budgetCatSelect.innerHTML = buildCategoryOptions('', false); }
}

function updateBudgetMonthSelector() {
    const selector = document.getElementById('budgetMonthSelect');
    if (selector) {
        const current = selector.value || new Date().toISOString().slice(0,7);
        selector.innerHTML = '';
        const today = new Date();
        for (let i = -6; i <= 6; i++) {
            const d = new Date(today.getFullYear(), today.getMonth() + i, 1);
            const val = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
            selector.innerHTML += `<option value="${val}" ${current===val ? 'selected' : ''}>${d.toLocaleDateString('es', { month:'long', year:'numeric' })}</option>`;
        }
        selector.addEventListener('change', () => { renderBudgetsList(); renderBudgetPieChart(); });
    }
}

// ========== FUNCIONES GLOBALES PARA ONCLICK ==========
window.filterTransactionsByAccount = (accId) => {
    const accSelect = document.getElementById('filterAccount');
    if (accSelect) {
        accSelect.value = accId;
    }
    switchView('transactions');
    renderTransactionsList();
};

window.undoLastDelete = () => {
    if (deletedTransactionsStack.length === 0) {
        showToast('No hay transacciones para deshacer.', 'error');
        return;
    }
    const restored = deletedTransactionsStack.pop();
    transactions.push(restored);
    recalculateAllBalances();
    saveToLocalStorage();
    syncToCloud();
    refreshAllViews();
    showToast(`Transacción restaurada: ${restored.note || 'Sin nota'}`, 'success');
};

function updateUndoButtonVisibility() {
    const btn = document.getElementById('undoDeleteBtn');
    if (btn) {
        if (deletedTransactionsStack.length > 0) {
            btn.style.display = 'inline-flex';
            btn.innerHTML = `<i class="fas fa-undo"></i> Deshacer (${deletedTransactionsStack.length})`;
        } else {
            btn.style.display = 'none';
        }
    }
}
window.updateUndoButtonVisibility = updateUndoButtonVisibility;
window.deleteTransactionHandler = (id) => { if (confirm('¿Eliminar esta transacción?')) deleteTransaction(id); };
window.deleteAccountHandler = (id) => { if (confirm('¿Eliminar esta billetera?')) deleteAccount(id); };
window.deleteCategoryHandler = (id) => { if (confirm('¿Eliminar esta categoría?')) deleteCategory(id); };
window.deleteBudget = (id) => { if (confirm('¿Eliminar este presupuesto?')) deleteBudget(id); };
window.deleteGoalHandler = (id) => { if (confirm('¿Eliminar esta meta?')) deleteGoal(id); };
function updateBudgetCurrentSpentDisplay() {
    const row = document.getElementById('budgetCurrentSpentRow');
    const display = document.getElementById('budgetCurrentSpent');
    if (!row || !display) return;
    const categoryId = document.getElementById('budgetCategoryId')?.value;
    const month = document.getElementById('budgetMonth')?.value;
    if (!categoryId || !month) { row.style.display = 'none'; return; }
    const spent = Array.isArray(transactions)
        ? transactions.filter(t => t.catId === categoryId && t.type === 'gasto' && t.date.slice(0,7) === month).reduce((sum, t) => sum + parseFloat(t.amount), 0)
        : 0;
    display.textContent = formatCurrency(spent);
    row.style.display = 'block';
}

window.editBudget = (id) => {
    const budget = budgets.find(b => b.id === id);
    if (!budget) return;
    const budgetCategoryIdSearch = document.getElementById('budgetCategoryIdSearch');
    if (budgetCategoryIdSearch) budgetCategoryIdSearch.value = '';
    document.getElementById('budgetId').value = budget.id;
    document.getElementById('budgetCategoryId').value = budget.categoryId;
    document.getElementById('budgetAmount').value = budget.amount;
    document.getElementById('budgetMonth').value = budget.month;
    document.getElementById('budgetDueDate').value = budget.dueDate || '';
    updateBudgetCurrentSpentDisplay();
    openModal('budgetModal');
};

window.openExtraExpensesModal = () => {
    const selectedMonth = document.getElementById('budgetMonthSelect')?.value || new Date().toISOString().slice(0,7);
    const monthly = budgets.filter(b => b.month === selectedMonth);
    const budgetedCatIds = new Set(monthly.map(b => b.categoryId));
    const extraTransactions = Array.isArray(transactions)
        ? transactions.filter(t => t.type === 'gasto' && t.date.slice(0,7) === selectedMonth && !budgetedCatIds.has(t.catId))
        : [];
    const extraTotal = extraTransactions.reduce((sum, t) => sum + parseFloat(t.amount), 0);

    const byCategory = {};
    extraTransactions.forEach(t => {
        if (!byCategory[t.catId]) byCategory[t.catId] = 0;
        byCategory[t.catId] += parseFloat(t.amount);
    });
    const rows = Object.entries(byCategory)
        .map(([catId, amount]) => ({ catId, amount, percent: extraTotal > 0 ? (amount / extraTotal) * 100 : 0 }))
        .sort((a, b) => b.amount - a.amount);

    const list = document.getElementById('extraExpensesList');
    if (list) {
        list.innerHTML = rows.length ? rows.map(r => {
            const cat = categories.find(c => c.id === r.catId);
            const parentCat = cat && cat.parentId ? categories.find(p => p.id === cat.parentId) : null;
            const catImg = cat ? (cat.imageUrl || (parentCat && parentCat.imageUrl) || '') : '';
            return `
            <div style="display:flex; align-items:center; gap:10px; padding:10px; background:#f8fafc; border-radius:8px;">
                ${catImg ? `<img src="${catImg}" style="width:32px;height:32px;object-fit:cover;border-radius:8px;">` : `<div style="width:32px;height:32px;background:${cat?.color || '#ccc'};border-radius:8px;"></div>`}
                <div style="flex:1;">
                    <strong>${escapeHtml(getCategoryName(r.catId))}</strong>
                    <div style="font-size:0.85rem; color:#64748b;">${formatCurrency(r.amount)} · ${r.percent.toFixed(2)}%</div>
                </div>
            </div>`;
        }).join('') : '<div class="empty-state">Sin gastos extras este mes.</div>';
    }
    openModal('extraExpensesModal');
};

window.replicateBudgetToNextMonth = (budgetId) => {
    const budget = budgets.find(b => b.id === budgetId);
    if (!budget) return;

    // Si ya estaba marcado como replicado, el segundo toque solo lo desmarca
    if (budget.replicated) {
        updateBudget(budgetId, { replicated: false });
        return;
    }

    // Calcular el mes siguiente
    const [year, month] = budget.month.split('-').map(Number);
    let nextMonthVal = month + 1;
    let nextYearVal = year;
    if (nextMonthVal > 12) {
        nextMonthVal = 1;
        nextYearVal += 1;
    }
    const nextMonthStr = `${nextYearVal}-${String(nextMonthVal).padStart(2, '0')}`;

    const existing = budgets.find(b => b.categoryId === budget.categoryId && b.month === nextMonthStr);
    if (existing) {
        const cat = categories.find(c => c.id === budget.categoryId);
        const catName = cat ? cat.name : 'esta categoría';
        if (confirm(`Ya existe un presupuesto para "${catName}" en el siguiente mes (${nextMonthStr}). ¿Deseas actualizar su monto a ${formatCurrency(budget.amount)}?`)) {
            updateBudget(existing.id, { amount: budget.amount });
            updateBudget(budgetId, { replicated: true });
        }
    } else {
        addBudget({
            categoryId: budget.categoryId,
            amount: budget.amount,
            month: nextMonthStr
        });
        updateBudget(budgetId, { replicated: true });
    }
};

window.addTransactionFromBudget = (categoryId, amount) => {
    // Abrir formulario de transacción autocompletado como "gasto"
    const modal = document.getElementById('transactionModal');
    if (!modal) return;
    
    updateFilters();
    
    document.getElementById('modalTitle').innerText = 'Nueva transacción';
    document.getElementById('transactionId').value = '';
    document.getElementById('date').value = new Date().toISOString().split('T')[0];
    
    document.querySelectorAll('.type-btn').forEach(b => b.classList.remove('active'));
    const gastoBtn = document.querySelector('.type-btn[data-type="gasto"]');
    if (gastoBtn) gastoBtn.classList.add('active');
    toggleTransferFields('gasto');
    
    document.getElementById('amount').value = amount;
    document.getElementById('categoryId').value = categoryId || '';
    document.getElementById('note').value = '';
    
    if (accounts.length > 0) {
        document.getElementById('accId').value = accounts[0].id;
    }
    
    const hasDiscountCheck = document.getElementById('hasDiscount');
    const discountFields = document.getElementById('discountFields');
    if (hasDiscountCheck) hasDiscountCheck.checked = false;
    if (discountFields) discountFields.style.display = 'none';
    
    openModal('transactionModal');
};

function toggleTransferFields(type) {
    const destGroup = document.getElementById('destAccGroup');
    const catGroup = document.getElementById('categoryFormGroup');
    const discountGroup = document.querySelector('.discount-group');
    const accLabel = document.getElementById('accIdLabel');
    const catSelect = document.getElementById('categoryId');
    
    if (type === 'transferencia') {
        if (destGroup) destGroup.style.display = 'block';
        if (catGroup) catGroup.style.display = 'none';
        if (discountGroup) discountGroup.style.display = 'none';
        if (accLabel) accLabel.innerText = 'Billetera Origen';
        if (catSelect) catSelect.removeAttribute('required');
    } else {
        if (destGroup) destGroup.style.display = 'none';
        if (catGroup) catGroup.style.display = 'block';
        if (discountGroup) discountGroup.style.display = 'block';
        if (accLabel) accLabel.innerText = 'Billetera';
        if (catSelect) catSelect.setAttribute('required', 'required');
    }
}

window.editTransaction = (id) => {
    const modal = document.getElementById('transactionModal');
    if (!modal) return;
    document.getElementById('modalTitle').innerText = id ? 'Editar transacción' : 'Nueva transacción';
    document.getElementById('transactionId').value = id || '';
    document.getElementById('date').value = new Date().toISOString().split('T')[0];
    document.querySelectorAll('.type-btn').forEach(b => b.classList.remove('active'));
    const categoryIdSearch = document.getElementById('categoryIdSearch');
    if (categoryIdSearch) categoryIdSearch.value = '';
    
    updateFilters();
    
    if (id) {
        const t = transactions.find(tx => tx.id === id);
        if (t) {
            document.getElementById('amount').value = t.amount;
            document.getElementById('date').value = t.date.split('T')[0];
            document.getElementById('categoryId').value = t.catId || '';
            document.getElementById('accId').value = t.accId;
            if (t.type === 'transferencia') {
                document.getElementById('destAccId').value = t.destAccId || '';
            }
            document.getElementById('note').value = t.note || '';
            const typeBtn = document.querySelector(`.type-btn[data-type="${t.type}"]`);
            if (typeBtn) typeBtn.classList.add('active');
            
            toggleTransferFields(t.type);
            
            const hasDiscountCheck = document.getElementById('hasDiscount');
            const discountFields = document.getElementById('discountFields');
            if (t.discount) {
                if (hasDiscountCheck) hasDiscountCheck.checked = true;
                if (discountFields) discountFields.style.display = 'block';
                if (t.discountPercent) {
                    const percentRadio = document.querySelector('input[name="discountType"][value="percent"]');
                    if (percentRadio) percentRadio.checked = true;
                    document.getElementById('discountValue').value = t.discountPercent;
                } else {
                    const fixedRadio = document.querySelector('input[name="discountType"][value="fixed"]');
                    if (fixedRadio) fixedRadio.checked = true;
                    document.getElementById('discountValue').value = t.discountFixed;
                }
            } else {
                if (hasDiscountCheck) hasDiscountCheck.checked = false;
                if (discountFields) discountFields.style.display = 'none';
            }
        }
    } else {
        const gastoBtn = document.querySelector('.type-btn[data-type="gasto"]');
        if (gastoBtn) gastoBtn.classList.add('active');
        toggleTransferFields('gasto');
        document.getElementById('amount').value = '';
        document.getElementById('note').value = '';
        document.getElementById('hasDiscount').checked = false;
        document.getElementById('discountFields').style.display = 'none';
    }
    openModal('transactionModal');
};

window.editAccount = (id) => {
    const modal = document.getElementById('accountModal');
    if (!modal) return;
    document.getElementById('accountModalTitle').innerText = id ? 'Editar billetera' : 'Nueva billetera';
    document.getElementById('accountId').value = id || '';
    if (id) {
        const acc = accounts.find(a => a.id === id);
        if (acc) {
            document.getElementById('accName').value = acc.name;
            document.getElementById('accIcon').value = acc.icon || 'fa-wallet';
            document.getElementById('accColor').value = acc.color;
            document.getElementById('accImageUrl').value = acc.imageUrl || '';
        }
    } else {
        document.getElementById('accName').value = '';
        document.getElementById('accIcon').value = 'fa-wallet';
        document.getElementById('accColor').value = 'bg-emerald-100 text-emerald-600';
        document.getElementById('accImageUrl').value = '';
    }
    openModal('accountModal');
};

function openCategoryModal(id, presetParentId) {
    const modal = document.getElementById('categoryModal');
    if (!modal) return;

    const parentSelect = document.getElementById('catParentId');
    if (parentSelect) {
        // Only top-level categories can be parents (no nested subcategories)
        parentSelect.innerHTML = '<option value="">— Ninguna (categoría principal) —</option>' +
            categories
                .filter(c => !c.parentId && c.id !== id)
                .map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`)
                .join('');
    }

    document.getElementById('categoryModalTitle').innerText = id ? 'Editar categoría' : 'Nueva categoría';
    document.getElementById('categoryId').value = id || '';

    if (id) {
        const cat = categories.find(c => c.id === id);
        if (cat) {
            document.getElementById('catName').value = cat.name;
            document.getElementById('catColor').value = cat.color;
            document.getElementById('catImageUrl').value = cat.imageUrl || '';
            if (parentSelect) parentSelect.value = cat.parentId || '';
        }
    } else {
        document.getElementById('catName').value = '';
        document.getElementById('catColor').value = '#10b981';
        document.getElementById('catImageUrl').value = '';
        if (parentSelect) parentSelect.value = presetParentId || '';
    }
    openModal('categoryModal');
}

window.editCategory = (id) => openCategoryModal(id, null);
window.addSubcategory = (parentId) => openCategoryModal(null, parentId);

window.editGoal = (id) => {
    const goal = goals.find(g => g.id === id);
    if (!goal) return;
    const newAmount = prompt(`Editar progreso de "${goal.name}"\nMonto actual: ${formatCurrency(goal.currentAmount)}\nMonto objetivo: ${formatCurrency(goal.targetAmount)}\nIngrese el nuevo monto ahorrado:`, goal.currentAmount);
    if (newAmount !== null) {
        const parsed = parseFloat(newAmount);
        if (!isNaN(parsed) && parsed >= 0 && parsed <= goal.targetAmount) {
            updateGoal(id, { currentAmount: parsed });
        } else { showToast('Monto inválido', 'error'); }
    }
};

window.editCedear = (key) => {
    const { ticker, broker } = cedearFromKey(key);
    document.getElementById('cedearTicker').value = key;
    
    const brokerSelect = document.getElementById('cedearBroker');
    const customGroup = document.getElementById('cedearBrokerCustomGroup');
    const customInput = document.getElementById('cedearBrokerCustom');
    
    if (brokerSelect) {
        const standardValues = ["", "IOL", "PPI", "Balanz", "Bull Market", "Cocos", "Comafi", "BIND"];
        if (broker && !standardValues.includes(broker)) {
            brokerSelect.value = 'Otro';
            if (customInput) customInput.value = broker;
            if (customGroup) customGroup.style.display = 'block';
        } else {
            brokerSelect.value = broker || '';
            if (customInput) customInput.value = '';
            if (customGroup) customGroup.style.display = 'none';
        }
    }
    
    document.getElementById('cedearAmount').value = cedearHoldings[key] || 0;
    document.getElementById('cedearPrice').value = cedearPrices[ticker] || '';
    document.getElementById('cedearImageUrl').value = cedearCustomImages[key] || cedearCustomImages[ticker] || '';
    document.getElementById('cedearType').value = (cedearMeta[key] && cedearMeta[key].type) || 'cedear';
    if (document.getElementById('cedearImagePreview')) document.getElementById('cedearImagePreview').innerHTML = '';
    updateCedearSelectOptions();
    setTimeout(() => { document.getElementById('cedearSelect').value = ticker; }, 0);
    openModal('cedearModal');
};

window.editBrokerNote = (brokerName) => {
    const current = cedearBrokerNotes[brokerName] || '';
    const newNote = prompt(`Nota para "${brokerName}" (deja vacío para borrarla):`, current);
    if (newNote === null) return; // cancelado
    if (newNote.trim()) {
        cedearBrokerNotes[brokerName] = newNote.trim();
    } else {
        delete cedearBrokerNotes[brokerName];
    }
    saveToLocalStorage();
    syncToCloud();
    renderCapitalView();
};

window.deleteCedearHandler = (key) => {
    const { ticker, broker } = cedearFromKey(key);
    const label = broker ? `${ticker} (${broker})` : ticker;
    if (confirm(`¿Eliminar ${label}?`)) {
        // Borrar completamente de todos los stores
        delete cedearHoldings[key];
        delete cedearMeta[key];
        delete cedearCustomImages[key];
        // Eliminar precio si el ticker ya no tiene más posiciones en ningún broker
        const tickerStillExists = Object.keys(cedearHoldings).some(k => cedearFromKey(k).ticker === ticker);
        if (!tickerStillExists) delete cedearPrices[ticker];
        // Eliminar del historial si estaba ahí
        delete cedearDeleted[key];
        saveToLocalStorage();
        syncToCloud();
        renderCapitalView();
        showToast(`${label} eliminado`, 'success');
    }
};

window.restoreCedear = (key) => {
    const data = cedearDeleted[key];
    if (!data) return;
    const { ticker } = cedearFromKey(key);
    cedearHoldings[key] = data.amount;
    cedearMeta[key] = { broker: data.broker || '', type: data.type || 'cedear' };
    if (data.imageUrl) cedearCustomImages[key] = data.imageUrl;
    if (data.price) cedearPrices[ticker] = data.price;
    delete cedearDeleted[key];
    saveToLocalStorage();
    syncToCloud();
    renderCapitalView();
    showToast(`${ticker} restaurado a tu cartera`, 'success');
};

window.permanentDeleteCedear = (key) => {
    const { ticker, broker } = cedearFromKey(key);
    const label = broker ? `${ticker} (${broker})` : ticker;
    if (confirm(`¿Eliminar permanentemente ${label} del historial? Esta acción no se puede deshacer.`)) {
        delete cedearDeleted[key];
        saveToLocalStorage();
        syncToCloud();
        renderCapitalView();
        showToast(`${label} eliminado permanentemente`, 'success');
    }
};

function updateCedearSelectOptions() {
    const select = document.getElementById('cedearSelect');
    const typeEl = document.getElementById('cedearType');
    const currentType = typeEl ? typeEl.value : 'cedear';
    const currentKey = document.getElementById('cedearTicker').value;
    const { ticker: currentTicker } = currentKey ? cedearFromKey(currentKey) : { ticker: '' };

    if (currentType === 'accion_arg') {
        const tickers = Object.keys(MERVAL_STOCKS).sort();
        select.innerHTML = '<option value="">-- Seleccionar Accion AR --</option>' +
            tickers.map(t =>
                `<option value="${t}" ${t === currentTicker ? 'selected' : ''}>${t} - ${MERVAL_STOCKS[t].name} (${MERVAL_STOCKS[t].panel})</option>`
            ).join('');
    } else {
        const allTickers = Object.keys(BYMA_RATIOS).sort();
        select.innerHTML = '<option value="">-- Seleccionar CEDEAR --</option>' +
            allTickers.map(ticker =>
                `<option value="${ticker}" ${ticker === currentTicker ? 'selected' : ''}>${ticker} (ratio ${BYMA_RATIOS[ticker]}:1)</option>`
            ).join('');
    }
}

function openModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
        modal.classList.add('active');
        window.currentModal = modal;
    }
}

function closeModal() {
    if (window.currentModal) {
        window.currentModal.classList.remove('active');
        window.currentModal = null;
    }
}

function switchView(viewId) {
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    const targetView = document.getElementById(`${viewId}View`);
    if (targetView) targetView.classList.add('active');
    document.querySelectorAll('.nav-item').forEach(item => {
        item.classList.remove('active');
        if (item.dataset.view === viewId) item.classList.add('active');
    });
    const titles = {
        dashboard: 'Dashboard',
        transactions: 'Transacciones',
        accounts: 'Billeteras',
        categories: 'Categorías',
        budgets: 'Presupuestos',
        goals: 'Metas',
        calendar: 'Calendario',
        bitcoin: 'Bitcoin',
        capital: 'Capital',
        expenses:  'Gastos',
        discounts: 'Reintegros y Descuentos',
        dolar: 'Dólar (USD)',
        trade: 'Trading de Activos',
    };
    const titleElem = document.getElementById('currentViewTitle');
    if (titleElem) titleElem.innerText = titles[viewId] || 'Dashboard';
    if (viewId === 'expenses')  renderExpenseReport();
    if (viewId === 'capital')   renderCapitalView();
    if (viewId === 'trade')     renderTradeView();
    if (viewId === 'discounts') renderDiscountsSection(discountPeriod);
    if (viewId === 'dolar') {
        renderUSDHistory();
        renderDashboardDolar();
    }
}

// ========== EVENT LISTENERS ==========
document.addEventListener('DOMContentLoaded', () => {
    const dashMonthSelect = document.getElementById('dashboardMonthSelect');
    if (dashMonthSelect) {
        dashMonthSelect.value = new Date().toISOString().slice(0, 7);
    }
    initializeData();
    refreshAllViews();
    switchView('dashboard');

    setupCategorySearch('filterCategorySearch', 'filterCategory');
    setupCategorySearch('categoryIdSearch', 'categoryId');
    setupCategorySearch('budgetCategoryIdSearch', 'budgetCategoryId');

    document.querySelectorAll('.nav-item').forEach(item => {
        item.addEventListener('click', (e) => { e.preventDefault(); switchView(item.dataset.view); });
    });
    document.querySelectorAll('[data-view]').forEach(link => {
        link.addEventListener('click', (e) => { e.preventDefault(); switchView(link.dataset.view); });
    });
    
    document.getElementById('addTransactionBtn')?.addEventListener('click', () => window.editTransaction(null));
    document.getElementById('addTransactionBtn2')?.addEventListener('click', () => window.editTransaction(null));
    document.getElementById('addAccountBtn')?.addEventListener('click', () => window.editAccount(null));
    document.getElementById('addCategoryBtn')?.addEventListener('click', () => openCategoryModal(null, null));
    document.getElementById('addBudgetBtn')?.addEventListener('click', () => {
        document.getElementById('budgetId').value = '';
        document.getElementById('budgetCategoryId').value = '';
        document.getElementById('budgetAmount').value = '';
        document.getElementById('budgetMonth').value = new Date().toISOString().slice(0,7);
        document.getElementById('budgetDueDate').value = '';
        const budgetCategoryIdSearch = document.getElementById('budgetCategoryIdSearch');
        if (budgetCategoryIdSearch) budgetCategoryIdSearch.value = '';
        updateBudgetCurrentSpentDisplay();
        openModal('budgetModal');
    });
    document.getElementById('budgetCategoryId')?.addEventListener('change', updateBudgetCurrentSpentDisplay);
    document.getElementById('budgetMonth')?.addEventListener('change', updateBudgetCurrentSpentDisplay);
    document.getElementById('addGoalBtn')?.addEventListener('click', () => {
        document.getElementById('goalId').value = '';
        document.getElementById('goalName').value = '';
        document.getElementById('goalTarget').value = '';
        document.getElementById('goalColor').value = '#3b82f6';
        document.getElementById('goalImageUrl').value = '';
        openModal('goalModal');
    });
    document.getElementById('importBackupBtn')?.addEventListener('click', () => {
        const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json';
        inp.onchange = (e) => { const file = e.target.files[0]; if (file) { const r = new FileReader(); r.onload = (ev) => importFromJSON(ev.target.result); r.readAsText(file); } };
        inp.click();
    });
    document.getElementById('exportBackupBtn')?.addEventListener('click', exportToJSON);
    document.getElementById('backupSheetsBtn')?.addEventListener('click', backupToGoogleSheets);
    document.getElementById('shareWalletBtn')?.addEventListener('click', () => generateShareCode());
    document.getElementById('leaveWalletBtn')?.addEventListener('click', leaveSharedWallet);
    document.getElementById('barrierLoginBtn')?.addEventListener('click', loginWithGoogle);

    document.getElementById('joinWalletBtn')?.addEventListener('click', () => {
        const input = document.getElementById('joinCodeInput');
        if (input) input.value = '';
        openModal('joinCodeModal');
    });

    document.getElementById('copyShareCodeBtn')?.addEventListener('click', () => {
        const code = document.getElementById('shareCodeDisplay')?.textContent || '';
        if (!code || code === '————') return;
        navigator.clipboard.writeText(code)
            .then(() => showToast('Código copiado al portapapeles', 'success'))
            .catch(() => showToast(`Código: ${code}`, 'success'));
    });

    document.getElementById('confirmJoinBtn')?.addEventListener('click', () => {
        const code = document.getElementById('joinCodeInput')?.value || '';
        if (!code.trim()) { showToast('Ingresá un código', 'error'); return; }
        closeModal();
        joinWithCode(code);
    });

    document.getElementById('joinCodeInput')?.addEventListener('input', e => {
        e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    });
    document.getElementById('loginGoogleBtn')?.addEventListener('click', loginWithGoogle);
    document.getElementById('logoutBtn')?.addEventListener('click', logout);
    document.getElementById('addBtcBtn')?.addEventListener('click', () => { const amt = parseFloat(document.getElementById('btcAmount')?.value); if(amt>0) addBTC(amt); });
    document.getElementById('removeBtcBtn')?.addEventListener('click', () => { const amt = parseFloat(document.getElementById('btcAmount')?.value); if(amt>0) removeBTC(amt); });
    document.getElementById('addSolBtn')?.addEventListener('click', () => { const amt = parseFloat(document.getElementById('solAmount')?.value); if(amt>0) addSOL(amt); });
    document.getElementById('removeSolBtn')?.addEventListener('click', () => { const amt = parseFloat(document.getElementById('solAmount')?.value); if(amt>0) removeSOL(amt); });
    document.getElementById('addBnbBtn')?.addEventListener('click', () => { const amt = parseFloat(document.getElementById('bnbAmount')?.value); if(amt>0) addBNB(amt); });
    document.getElementById('removeBnbBtn')?.addEventListener('click', () => { const amt = parseFloat(document.getElementById('bnbAmount')?.value); if(amt>0) removeBNB(amt); });
    document.getElementById('addNexoBtn')?.addEventListener('click', () => { const amt = parseFloat(document.getElementById('nexoAmount')?.value); if(amt>0) addNEXO(amt); });
    document.getElementById('removeNexoBtn')?.addEventListener('click', () => { const amt = parseFloat(document.getElementById('nexoAmount')?.value); if(amt>0) removeNEXO(amt); });
    document.getElementById('addUsdBtn')?.addEventListener('click', () => { const amt = parseFloat(document.getElementById('usdAmount')?.value); if(amt>0) addUSD(amt); });
    document.getElementById('removeUsdBtn')?.addEventListener('click', () => { const amt = parseFloat(document.getElementById('usdAmount')?.value); if(amt>0) removeUSD(amt); });
    document.getElementById('addCedearBtn')?.addEventListener('click', () => {
        document.getElementById('cedearTicker').value = '';
        document.getElementById('cedearAmount').value = '';
        document.getElementById('cedearPrice').value = '';
        if (document.getElementById('cedearBroker')) document.getElementById('cedearBroker').value = '';
        if (document.getElementById('cedearBrokerCustom')) document.getElementById('cedearBrokerCustom').value = '';
        if (document.getElementById('cedearBrokerCustomGroup')) document.getElementById('cedearBrokerCustomGroup').style.display = 'none';
        if (document.getElementById('cedearImageUrl')) document.getElementById('cedearImageUrl').value = '';
        if (document.getElementById('cedearImagePreview')) document.getElementById('cedearImagePreview').innerHTML = '';
        updateCedearSelectOptions();
        openModal('cedearModal');
    });
    // Listener cambio de tipo en modal CEDEAR/AccionAR
    document.getElementById('cedearType')?.addEventListener('change', () => {
        const type = document.getElementById('cedearType').value;
        const isArg = type === 'accion_arg';
        const title = document.getElementById('cedearModalTitle');
        const selLabel = document.getElementById('cedearSelectLabel');
        const amtLabel = document.getElementById('cedearAmountLabel');
        const priceLabel = document.getElementById('cedearPriceLabel');
        const hint = document.getElementById('cedearHint');
        if (title) title.textContent = isArg ? 'Agregar / Editar Accion AR' : 'Agregar / Editar CEDEAR';
        if (selLabel) selLabel.textContent = isArg ? 'Ticker / Accion' : 'Ticker / CEDEAR';
        if (amtLabel) amtLabel.textContent = isArg ? 'Cantidad de acciones' : 'Cantidad de CEDEARs';
        if (priceLabel) priceLabel.textContent = isArg
            ? 'Precio ARS (cotizacion actual — ingreso manual)'
            : 'Precio USD (opcional — se busca automaticamente)';
        if (hint) hint.textContent = isArg
            ? '💡 Precio en ARS × Cantidad. El USD se calcula con el Dolar MEP.'
            : '💡 El precio en ARS se calcula: (Precio USD ÷ Ratio) × Dolar MEP';
        document.getElementById('cedearTicker').value = '';
        updateCedearSelectOptions();
    });

    // Listener para broker personalizado (Otro)
    document.getElementById('cedearBroker')?.addEventListener('change', () => {
        const val = document.getElementById('cedearBroker').value;
        const customGroup = document.getElementById('cedearBrokerCustomGroup');
        if (customGroup) {
            customGroup.style.display = val === 'Otro' ? 'block' : 'none';
        }
    });

    // Boton Agregar Accion AR
    document.getElementById('addAccionBtn')?.addEventListener('click', () => {
        document.getElementById('cedearTicker').value = '';
        document.getElementById('cedearAmount').value = '';
        document.getElementById('cedearPrice').value = '';
        if (document.getElementById('cedearBroker')) document.getElementById('cedearBroker').value = '';
        if (document.getElementById('cedearBrokerCustom')) document.getElementById('cedearBrokerCustom').value = '';
        if (document.getElementById('cedearBrokerCustomGroup')) document.getElementById('cedearBrokerCustomGroup').style.display = 'none';
        if (document.getElementById('cedearImageUrl')) document.getElementById('cedearImageUrl').value = '';
        if (document.getElementById('cedearImagePreview')) document.getElementById('cedearImagePreview').innerHTML = '';
        if (document.getElementById('cedearType')) {
            document.getElementById('cedearType').value = 'accion_arg';
            document.getElementById('cedearType').dispatchEvent(new Event('change'));
        }
        openModal('cedearModal');
    });

    // Botones guardar icono crypto
    document.getElementById('saveSolIconBtn')?.addEventListener('click', () => saveCryptoIcon('SOL'));
    document.getElementById('saveBnbIconBtn')?.addEventListener('click', () => saveCryptoIcon('BNB'));
    document.getElementById('saveNexoIconBtn')?.addEventListener('click', () => saveCryptoIcon('NEXO'));

    // Sort buttons para acciones
    document.getElementById('sortAccionesValue')?.addEventListener('click', () => { accionSortBy = 'value'; renderCapitalView(); });
    document.getElementById('clearDeletedHistoryBtn')?.addEventListener('click', () => {
        if (Object.keys(cedearDeleted).length === 0) return;
        if (confirm('¿Limpiar todo el historial de eliminados? Esta acción no se puede deshacer.')) {
            cedearDeleted = {};
            saveToLocalStorage();
            syncToCloud();
            renderCapitalView();
            showToast('Historial limpiado', 'success');
        }
    });
    document.getElementById('sortAccionesPercent')?.addEventListener('click', () => { accionSortBy = 'percent'; renderCapitalView(); });

    // Preview de imagen al seleccionar archivo local
    document.getElementById('cedearImageFile')?.addEventListener('change', (e) => {
        const file = e.target.files[0];
        const preview = document.getElementById('cedearImagePreview');
        if (file && preview) {
            const reader = new FileReader();
            reader.onload = ev => {
                preview.innerHTML = `<img src="${ev.target.result}" style="max-width:100px;max-height:80px;border-radius:8px;border:1px solid #e2e8f0;">`;
            };
            reader.readAsDataURL(file);
        }
    });
    document.getElementById('generateExpenseReportBtn')?.addEventListener('click', () => renderExpenseReport());
    document.getElementById('expenseBtnDaily')?.addEventListener('click', () => { expenseChartPeriod = 'daily'; renderExpenseReport(); });
    document.getElementById('expenseBtnWeekly')?.addEventListener('click', () => { expenseChartPeriod = 'weekly'; renderExpenseReport(); });
    document.getElementById('expenseBtnMonthly')?.addEventListener('click', () => { expenseChartPeriod = 'monthly'; renderExpenseReport(); });
    document.getElementById('sortPercentAsc')?.addEventListener('click', () => sortExpensePercent('asc'));
    document.getElementById('sortPercentDesc')?.addEventListener('click', () => sortExpensePercent('desc'));
    // Filtros categoría detalle
    document.getElementById('catDetailBtnDay')?.addEventListener('click',   () => renderCategoryDetail('day'));
    document.getElementById('catDetailBtnWeek')?.addEventListener('click',  () => renderCategoryDetail('week'));
    document.getElementById('catDetailBtnMonth')?.addEventListener('click', () => renderCategoryDetail('month'));
    // Filtros descuentos
    document.getElementById('discountBtnDay')?.addEventListener('click',   () => renderDiscountsSection('day'));
    document.getElementById('discountBtnWeek')?.addEventListener('click',  () => renderDiscountsSection('week'));
    document.getElementById('discountBtnMonth')?.addEventListener('click', () => renderDiscountsSection('month'));
    document.getElementById('sortCedearsValue')?.addEventListener('click', () => { cedearSortBy = 'value'; renderCapitalView(); });
    document.getElementById('sortCedearsPercent')?.addEventListener('click', () => { cedearSortBy = 'percent'; renderCapitalView(); });
    document.getElementById('clearFilters')?.addEventListener('click', () => {
        const filterType = document.getElementById('filterType');
        const filterAccount = document.getElementById('filterAccount');
        const filterCategory = document.getElementById('filterCategory');
        const filterMonth = document.getElementById('filterMonth');
        const filterCategorySearch = document.getElementById('filterCategorySearch');
        if (filterType) filterType.value = 'all';
        if (filterAccount) filterAccount.value = 'all';
        if (filterCategory) filterCategory.value = 'all';
        if (filterMonth) filterMonth.value = '';
        if (filterCategorySearch) {
            filterCategorySearch.value = '';
            filterCategorySearch.dispatchEvent(new Event('input'));
        }
        renderTransactionsList();
    });
    document.getElementById('filterType')?.addEventListener('change', renderTransactionsList);
    document.getElementById('filterAccount')?.addEventListener('change', renderTransactionsList);
    document.getElementById('filterCategory')?.addEventListener('change', renderTransactionsList);
    document.getElementById('filterMonth')?.addEventListener('change', renderTransactionsList);
    document.getElementById('prevMonth')?.addEventListener('click', () => { currentCalendarDate.setMonth(currentCalendarDate.getMonth()-1); renderCalendar(); });
    document.getElementById('nextMonth')?.addEventListener('click', () => { currentCalendarDate.setMonth(currentCalendarDate.getMonth()+1); renderCalendar(); });
    document.getElementById('expenseReportType')?.addEventListener('change', () => renderExpenseReport());
    document.getElementById('expenseReportMonth')?.addEventListener('change', () => renderExpenseReport());
    document.getElementById('expenseAccountFilter')?.addEventListener('change', () => {
        renderCategoryDetail(categoryDetailPeriod);
        renderDiscountsSection(discountPeriod);
    });
    
    document.getElementById('transactionForm')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const id = document.getElementById('transactionId').value;
        const type = document.querySelector('.type-btn.active')?.dataset.type;
        if (!type) return;
        let amount = parseFloat(document.getElementById('amount').value);
        const date = document.getElementById('date').value;
        const catId = document.getElementById('categoryId').value;
        const accId = document.getElementById('accId').value;
        const destAccId = document.getElementById('destAccId')?.value;
        const note = document.getElementById('note').value;
        
        if (type === 'transferencia') {
            if (accId === destAccId) { showToast("La billetera destino debe ser distinta", "error"); return; }
        } else {
            if (!catId) { showToast("Selecciona una categoría", "error"); return; }
        }
        
        const hasDiscount = document.getElementById('hasDiscount')?.checked;
        let discountPercent=0, discountFixed=0, originalAmount=amount;
        if (hasDiscount && type !== 'transferencia') {
            const discountType = document.querySelector('input[name="discountType"]:checked')?.value;
            const discountVal = parseFloat(document.getElementById('discountValue').value);
            if (discountType === 'percent') { discountPercent = discountVal; amount = originalAmount * (1 - discountVal/100); }
            else if (discountType === 'fixed') { discountFixed = discountVal; amount = originalAmount - discountVal; }
        }
        
        const txData = { 
            amount, 
            originalAmount, 
            catId: type === 'transferencia' ? null : catId, 
            accId, 
            destAccId: type === 'transferencia' ? destAccId : null,
            note, 
            type, 
            date: new Date(date).toISOString(), 
            discount: type === 'transferencia' ? false : hasDiscount, 
            discountPercent: type === 'transferencia' ? 0 : discountPercent, 
            discountFixed: type === 'transferencia' ? 0 : discountFixed, 
            currency: 'ARS' 
        };
        if (id) updateTransaction(id, txData);
        else addTransaction(txData);
        closeModal();
    });
    document.getElementById('accountForm')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const id = document.getElementById('accountId').value;
        const name = document.getElementById('accName').value;
        const icon = document.getElementById('accIcon').value;
        const color = document.getElementById('accColor').value;
        const imageUrl = document.getElementById('accImageUrl').value;
        if (id) updateAccount(id, { name, icon, color, imageUrl });
        else addAccount({ name, icon, color, imageUrl });
        closeModal();
    });
    document.getElementById('categoryForm')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const id = document.getElementById('categoryId').value;
        const name = document.getElementById('catName').value;
        const color = document.getElementById('catColor').value;
        const imageUrl = document.getElementById('catImageUrl').value;
        const parentId = document.getElementById('catParentId')?.value || null;
        if (id) updateCategory(id, { name, color, imageUrl, parentId: parentId || null });
        else addCategory({ name, color, imageUrl, parentId: parentId || null });
        closeModal();
    });
    document.getElementById('budgetForm')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const id = document.getElementById('budgetId').value;
        const categoryId = document.getElementById('budgetCategoryId').value;
        const amount = document.getElementById('budgetAmount').value;
        const month = document.getElementById('budgetMonth').value;
        const dueDate = document.getElementById('budgetDueDate').value || null;
        if (!categoryId || !amount || !month) { showToast("Completa todos los campos", "error"); return; }
        if (id) updateBudget(id, { categoryId, amount: parseFloat(amount), month, dueDate });
        else addBudget({ categoryId, amount: parseFloat(amount), month, dueDate });
        closeModal();
    });
    document.getElementById('goalForm')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const id = document.getElementById('goalId').value;
        const name = document.getElementById('goalName').value;
        const targetAmount = document.getElementById('goalTarget').value;
        const color = document.getElementById('goalColor').value;
        const imageUrl = document.getElementById('goalImageUrl').value;
        if (!name || !targetAmount) { showToast("Completa los campos obligatorios", "error"); return; }
        if (id) updateGoal(id, { name, targetAmount: parseFloat(targetAmount), color, imageUrl });
        else addGoal({ name, targetAmount: parseFloat(targetAmount), color, imageUrl });
        closeModal();
    });
    document.getElementById('editBtcForm')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const id = document.getElementById('editBtcId').value;
        const amount = parseFloat(document.getElementById('editBtcAmount').value);
        const type = document.getElementById('editBtcType').value;
        const note = document.getElementById('editBtcNote').value;
        const imageUrl = document.getElementById('editBtcImageUrl').value;
        if (isNaN(amount) || amount <= 0) { showToast("Cantidad inválida", "error"); return; }
        updateBtcMovement(id, { amount, type, note, imageUrl });
        closeModal();
    });
    document.getElementById('editUsdForm')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const id = document.getElementById('editUsdId').value;
        const amount = parseFloat(document.getElementById('editUsdAmount').value);
        const type = document.getElementById('editUsdType').value;
        const note = document.getElementById('editUsdNote').value;
        const imageUrl = document.getElementById('editUsdImageUrl').value;
        if (isNaN(amount) || amount <= 0) { showToast("Cantidad inválida", "error"); return; }
        updateUsdMovement(id, { amount, type, note, imageUrl });
        closeModal();
    });
    document.getElementById('cedearForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const ticker = document.getElementById('cedearSelect').value;
        let broker = document.getElementById('cedearBroker')?.value || '';
        if (broker === 'Otro') {
            broker = document.getElementById('cedearBrokerCustom')?.value.trim() || 'Otro';
        }
        const amount = parseFloat(document.getElementById('cedearAmount').value);
        const manualPrice = parseFloat(document.getElementById('cedearPrice').value);
        const imageUrlInput = document.getElementById('cedearImageUrl').value;
        const imageFileInput = document.getElementById('cedearImageFile');
        const cedearType = document.getElementById('cedearType').value;

        if (!ticker) { showToast("Selecciona un CEDEAR", "error"); return; }
        if (isNaN(amount) || amount < 0) { showToast("Cantidad inválida", "error"); return; }

        showToast(`Obteniendo precio de ${ticker}...`, 'success');

        // Si tiene precio manual lo usamos, si no buscamos en Alpha Vantage (no para acciones AR)
        if (!isNaN(manualPrice) && manualPrice > 0) {
            cedearPrices[ticker] = manualPrice;
        } else if (cedearType !== 'accion_arg') {
            await fetchCedearPrice(ticker);
        } else {
            showToast('Ingresa el precio en ARS manualmente', 'success');
        }

        const key = cedearKey(ticker, broker);

        // Imagen: preferir archivo subido, luego URL manual
        if (imageFileInput && imageFileInput.files && imageFileInput.files[0]) {
            const b64 = await fileToBase64(imageFileInput.files[0]);
            cedearCustomImages[key] = b64;
            imageFileInput.value = '';
        } else if (imageUrlInput) {
            cedearCustomImages[key] = imageUrlInput;
        }

        addOrUpdateCedear(ticker, broker, amount, cedearType);
        closeModal();
    });

    document.getElementById('prevTradeMonth')?.addEventListener('click', () => { currentTradeCalendarDate.setMonth(currentTradeCalendarDate.getMonth()-1); renderTradeView(); });
    document.getElementById('nextTradeMonth')?.addEventListener('click', () => { currentTradeCalendarDate.setMonth(currentTradeCalendarDate.getMonth()+1); renderTradeView(); });
    
    document.getElementById('tradeForm')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const id = document.getElementById('tradeId').value;
        const asset = document.getElementById('tradeAsset').value.toUpperCase().trim();
        const type = document.getElementById('tradeType').value;
        const amount = parseFloat(document.getElementById('tradeAmount').value);
        const price = parseFloat(document.getElementById('tradePrice').value);
        const currency = document.getElementById('tradeCurrency').value;
        const date = document.getElementById('tradeDate').value;
        const note = document.getElementById('tradeNote').value;
        
        if (!asset || isNaN(amount) || amount <= 0 || isNaN(price) || price <= 0) {
            showToast('Completa todos los campos con valores válidos', 'error');
            return;
        }
        
        const tradeData = {
            id: id || 'trade-' + Date.now(),
            asset,
            type,
            amount,
            price,
            currency,
            date: new Date(date + 'T00:00:00').toISOString(),
            note
        };
        
        if (id) {
            const index = trades.findIndex(t => t.id === id);
            if (index !== -1) trades[index] = tradeData;
        } else {
            trades.push(tradeData);
        }
        
        saveToLocalStorage();
        syncToCloud();
        renderTradeView();
        closeModal();
        showToast(id ? 'Trade actualizado' : 'Trade registrado', 'success');
    });

    document.querySelectorAll('.modal-close').forEach(btn => btn.addEventListener('click', closeModal));
    window.addEventListener('click', (e) => { if (e.target.classList.contains('modal')) closeModal(); });
    document.getElementById('menuToggle')?.addEventListener('click', () => document.getElementById('sidebar').classList.toggle('open'));
    document.getElementById('closeSidebar')?.addEventListener('click', () => document.getElementById('sidebar').classList.remove('open'));
    
    document.body.addEventListener('click', (e) => {
        if (e.target.classList.contains('type-btn')) {
            document.querySelectorAll('.type-btn').forEach(b => b.classList.remove('active'));
            e.target.classList.add('active');
            toggleTransferFields(e.target.dataset.type);
        }
    });
    document.body.addEventListener('change', (e) => {
        if (e.target.id === 'hasDiscount') {
            const df = document.getElementById('discountFields');
            if (df) df.style.display = e.target.checked ? 'block' : 'none';
        }
    });
});


// ════════════════════════════════════════════════════════
// CALCULADORA FLOTANTE
// ════════════════════════════════════════════════════════
(function () {
    let cExpr   = '';   // expresion mostrada arriba (ej: "12 + ")
    let cCurr   = '0';  // numero actual en pantalla
    let cEvaled = false;
    let cActiveOp = null;

    // Convierte x a string limpio (max 10 decimales, sin trailing zeros)
    function niceNum(x) {
        if (!isFinite(x)) return 'Error';
        const s = parseFloat(x.toFixed(10));
        return String(s);
    }

    // Formatea el numero para mostrar en pantalla (separadores de miles)
    function fmtDisplay(str) {
        if (str === 'Error' || str === '') return str || '0';
        if (str.endsWith('.')) return str;          // escribiendo decimal
        const n = parseFloat(str);
        if (isNaN(n)) return str;
        if (Math.abs(n) >= 1e13 || (Math.abs(n) < 1e-4 && n !== 0)) return n.toExponential(4);
        if (str.includes('.')) return str;          // mantener decimales tal cual
        const neg = str.startsWith('-');
        const abs = neg ? str.slice(1) : str;
        return (neg ? '-' : '') + parseInt(abs, 10).toLocaleString('es-AR');
    }

    // Evalua expresion con solo numeros y operadores basicos (sin eval externo)
    function safeEval(expr) {
        // Acepta: digitos, +, -, *, /, ., espacios, e (notacion cientifica)
        if (!/^[\d\s\+\-\*\/\.e]+$/.test(expr)) throw new Error('invalid');
        // eslint-disable-next-line no-new-func
        return Function('"use strict";return(' + expr + ')')();
    }

    function normalizeOp(v) {
        return v === '×' ? '*' : v === '÷' ? '/' : v === '−' ? '-' : v;
    }

    function updateDisplay() {
        const exprEl = document.getElementById('calcExpr');
        const numEl  = document.getElementById('calcNum');
        if (!exprEl || !numEl) return;
        exprEl.textContent = cExpr;
        const disp = fmtDisplay(cCurr);
        numEl.textContent  = disp;
        const len = disp.replace(/[^\d]/g, '').length;
        numEl.style.fontSize = len > 12 ? '1.1rem' : len > 9 ? '1.45rem' : '1.9rem';
    }

    function highlightOp() {
        document.querySelectorAll('.calc-btn.calc-op').forEach(b => {
            b.classList.toggle('active-op', b.dataset.calc === cActiveOp);
        });
    }

    window.calcDo = function (val) {
        const DIGITS = '0123456789';
        const OPS    = ['+', '−', '×', '÷'];

        if (val === 'C') {
            cExpr = ''; cCurr = '0'; cEvaled = false; cActiveOp = null;
        }
        else if (val === '⌫') {
            if (cEvaled || cCurr === 'Error') { cCurr = '0'; cExpr = ''; cEvaled = false; }
            else cCurr = cCurr.length > 1 ? cCurr.slice(0, -1) : '0';
        }
        else if (val === '±') {
            if (cCurr !== '0' && cCurr !== 'Error')
                cCurr = cCurr.startsWith('-') ? cCurr.slice(1) : '-' + cCurr;
        }
        else if (val === '%') {
            const n = parseFloat(cCurr);
            if (!isNaN(n)) cCurr = niceNum(n / 100);
        }
        else if (OPS.includes(val)) {
            // Encadenar: si hay expresion acumulada, evaluarla primero
            if (cExpr && !cEvaled) {
                try {
                    const e = (cExpr + cCurr).replace(/×/g,'*').replace(/÷/g,'/').replace(/−/g,'-');
                    cCurr = niceNum(safeEval(e));
                } catch (_) {}
            }
            cExpr    = cCurr + ' ' + val + ' ';
            cCurr    = '0';
            cEvaled  = false;
            cActiveOp = val;
        }
        else if (val === '=') {
            if (!cExpr) return;
            const full = cExpr + cCurr;
            const jsExpr = full.replace(/×/g,'*').replace(/÷/g,'/').replace(/−/g,'-');
            try {
                const r = safeEval(jsExpr);
                cExpr   = full + ' =';
                cCurr   = niceNum(r);
                cEvaled = true;
                cActiveOp = null;
            } catch (_) {
                cCurr = 'Error'; cExpr = ''; cEvaled = false;
            }
        }
        else if (val === '.') {
            if (cEvaled) { cCurr = '0.'; cExpr = ''; cEvaled = false; cActiveOp = null; }
            else if (!cCurr.includes('.')) cCurr += '.';
        }
        else if (DIGITS.includes(val)) {
            if (cEvaled) { cCurr = val; cExpr = ''; cEvaled = false; cActiveOp = null; }
            else if (cCurr === '0')  cCurr = val;
            else if (cCurr === '-0') cCurr = '-' + val;
            else if (cCurr !== 'Error' && cCurr.replace(/[^\d]/g,'').length < 15)
                cCurr += val;
        }

        updateDisplay();
        highlightOp();
    };

    window.toggleCalc = function () {
        const panel = document.getElementById('floatCalcPanel');
        if (!panel) return;
        const opening = !panel.classList.contains('open');
        panel.classList.toggle('open');
        if (opening) updateDisplay();
    };

    // ========== MINI CALCULADORA INTEGRADA MODAL ==========
    let modalCalcExpr = '';
    let modalCalcCurr = '0';
    let modalCalcEvaled = false;
    let modalCalcActiveOp = null;

    function updateModalCalcDisplay() {
        const exprElem = document.getElementById('modalCalcExpr');
        const numElem = document.getElementById('modalCalcNum');
        if (exprElem) exprElem.textContent = modalCalcExpr;
        if (numElem) numElem.textContent = modalCalcCurr;
    }

    window.modalCalcDo = function(val) {
        if (val === 'C') {
            modalCalcExpr = '';
            modalCalcCurr = '0';
            modalCalcActiveOp = null;
            modalCalcEvaled = false;
        } else if (val === '⌫') {
            if (modalCalcEvaled) {
                modalCalcExpr = '';
                modalCalcEvaled = false;
            }
            modalCalcCurr = modalCalcCurr.length > 1 ? modalCalcCurr.slice(0, -1) : '0';
        } else if (val === '±') {
            if (modalCalcCurr !== '0') {
                modalCalcCurr = modalCalcCurr.startsWith('-') ? modalCalcCurr.slice(1) : '-' + modalCalcCurr;
            }
        } else if (val === '%') {
            modalCalcCurr = (parseFloat(modalCalcCurr) / 100).toString();
        } else if (['+', '−', '×', '÷'].includes(val)) {
            if (modalCalcActiveOp && !modalCalcEvaled) {
                window.modalCalcDo('=');
            }
            modalCalcExpr = modalCalcCurr + ' ' + val + ' ';
            modalCalcActiveOp = val;
            modalCalcEvaled = true;
        } else if (val === '=') {
            if (!modalCalcActiveOp) return;
            const parts = modalCalcExpr.split(' ');
            const num1 = parseFloat(parts[0]);
            const num2 = parseFloat(modalCalcCurr);
            let res = 0;
            if (!isNaN(num1) && !isNaN(num2)) {
                if (modalCalcActiveOp === '+') res = num1 + num2;
                else if (modalCalcActiveOp === '−') res = num1 - num2;
                else if (modalCalcActiveOp === '×') res = num1 * num2;
                else if (modalCalcActiveOp === '÷') res = num2 !== 0 ? num1 / num2 : 0;
            }
            modalCalcExpr = modalCalcExpr + modalCalcCurr + ' =';
            modalCalcCurr = Number(res.toFixed(8)).toString();
            modalCalcActiveOp = null;
            modalCalcEvaled = true;
        } else if (val === '.') {
            if (modalCalcEvaled) {
                modalCalcCurr = '0.';
                modalCalcEvaled = false;
            } else if (!modalCalcCurr.includes('.')) {
                modalCalcCurr += '.';
            }
        } else {
            // Número
            if (modalCalcCurr === '0' || modalCalcEvaled) {
                modalCalcCurr = val;
                modalCalcEvaled = false;
            } else {
                modalCalcCurr += val;
            }
        }
        updateModalCalcDisplay();
    };

    window.toggleModalCalc = function() {
        const panel = document.getElementById('modalCalcPanel');
        if (!panel) return;
        const isHidden = panel.style.display === 'none' || panel.style.display === '';
        panel.style.display = isHidden ? 'block' : 'none';
        if (isHidden) {
            modalCalcExpr = '';
            modalCalcCurr = '0';
            modalCalcActiveOp = null;
            modalCalcEvaled = false;
            updateModalCalcDisplay();
        }
    };

    // ========== CHART TYPE TOGGLES ==========
    window.toggleChartType = (chartName) => {
        chartTypes[chartName] = chartTypes[chartName] === 'doughnut' ? 'bar' : 'doughnut';
        if (chartName === 'expense') updateExpenseChart();
        else if (chartName === 'income') updateIncomeChart();
        else if (chartName === 'budget') renderBudgetPieChart();
        else if (chartName === 'expenseReport') renderExpenseReport();
    };

    // ========== ZOOM DE GRAFICOS EN PANTALLA COMPLETA ==========
    let zoomChartInstance = null;
    window.zoomChart = (chartKey) => {
        const modal = document.getElementById('chartZoomModal');
        const canvas = document.getElementById('zoomChartCanvas');
        const titleElem = document.getElementById('zoomModalTitle');
        if (!modal || !canvas) return;
        
        let sourceChart = currentCharts[chartKey];
        if (!sourceChart) return;
        
        if (zoomChartInstance) zoomChartInstance.destroy();
        
        let title = "Gráfico Ampliado";
        if (chartKey === 'expense') title = "Gastos por Categoría";
        else if (chartKey === 'income') title = "Ingresos por Categoría";
        else if (chartKey === 'balance') title = "Balance por Billetera";
        if (titleElem) titleElem.textContent = title;
        
        // Deep copy of chart config to avoid mutating original charts
        const config = {
            type: sourceChart.config.type,
            data: JSON.parse(JSON.stringify(sourceChart.config.data)),
            options: JSON.parse(JSON.stringify(sourceChart.config.options))
        };
        
        // Make sure it looks nice in fullscreen and show legend
        if (config.options.plugins && config.options.plugins.legend) {
            config.options.plugins.legend.display = true;
            config.options.plugins.legend.position = 'bottom';
            config.options.plugins.legend.labels = {
                font: { size: 14 }
            };
        }
        
        // Restore callback formatters which don't survive deep copy stringify
        if (chartKey === 'expense' || chartKey === 'income') {
            config.options.plugins.tooltip = {
                callbacks: {
                    label: function(context) {
                        const label = context.label || '';
                        const value = context.raw;
                        const total = context.dataset.data.reduce((a,b) => a + b, 0);
                        const percentage = ((value / total) * 100).toFixed(1);
                        return `${label}: ${formatCurrency(value)} (${percentage}%)`;
                    }
                }
            };
        }
        
        if (config.options.scales) {
            if (config.options.scales.x && config.options.scales.x.ticks) {
                config.options.scales.x.ticks.callback = (value) => formatCurrency(value);
            }
            if (config.options.scales.y && config.options.scales.y.ticks) {
                config.options.scales.y.ticks.callback = (value) => formatCurrency(value);
            }
        }
        
        openModal('chartZoomModal');
        const ctx = canvas.getContext('2d');
        zoomChartInstance = new Chart(ctx, config);
    };

    // ========== LOGICA DE TRADING ==========
    function calculateTradesPnL() {
        const sortedTrades = [...trades].sort((a,b) => new Date(a.date) - new Date(b.date));
        const assetState = {};
        const tradeResults = [];
        
        let totalPurchasesARS = 0;
        let totalSalesARS = 0;
        let totalPurchasesUSD = 0;
        let totalSalesUSD = 0;
        let totalRealizedPnLARS = 0;
        let totalRealizedPnLUSD = 0;
        
        for (const trade of sortedTrades) {
            const qty = parseFloat(trade.amount) || 0;
            const price = parseFloat(trade.price) || 0;
            const currency = trade.currency || 'USD';
            const isBuy = trade.type === 'buy';
            const asset = trade.asset.toUpperCase().trim();
            
            let tradeVal = qty * price;
            let tradeValARS = currency === 'ARS' ? tradeVal : tradeVal * dolarMEP;
            let tradeValUSD = currency === 'USD' ? tradeVal : (dolarMEP > 0 ? tradeVal / dolarMEP : 0);
            
            if (isBuy) {
                if (currency === 'ARS') {
                    totalPurchasesARS += tradeVal;
                    totalPurchasesUSD += tradeValUSD;
                } else {
                    totalPurchasesUSD += tradeVal;
                    totalPurchasesARS += tradeValARS;
                }
            } else {
                if (currency === 'ARS') {
                    totalSalesARS += tradeVal;
                    totalSalesUSD += tradeValUSD;
                } else {
                    totalSalesUSD += tradeVal;
                    totalSalesARS += tradeValARS;
                }
            }
            
            if (!assetState[asset]) {
                assetState[asset] = { qty: 0, totalCost: 0, currency: currency };
            }
            
            const state = assetState[asset];
            
            let realizedPnL = 0;
            let realizedPnLARS = 0;
            let realizedPnLUSD = 0;
            
            if (isBuy) {
                state.qty += qty;
                state.totalCost += tradeVal;
            } else {
                // Sell: realized PnL based on WAC
                const avgPrice = state.qty > 0 ? (state.totalCost / state.qty) : 0;
                realizedPnL = (price - avgPrice) * qty;
                
                if (currency === 'ARS') {
                    realizedPnLARS = realizedPnL;
                    realizedPnLUSD = dolarMEP > 0 ? realizedPnL / dolarMEP : 0;
                } else {
                    realizedPnLUSD = realizedPnL;
                    realizedPnLARS = realizedPnL * dolarMEP;
                }
                
                totalRealizedPnLARS += realizedPnLARS;
                totalRealizedPnLUSD += realizedPnLUSD;
                
                // update holdings
                state.qty = Math.max(0, state.qty - qty);
                state.totalCost = state.qty * avgPrice;
            }
            
            tradeResults.push({
                ...trade,
                realizedPnL,
                realizedPnLARS,
                realizedPnLUSD,
                avgBuyPrice: state.qty > 0 ? (state.totalCost / state.qty) : 0
            });
        }
        
        return {
            tradeResults,
            totalPurchasesARS,
            totalSalesARS,
            totalPurchasesUSD,
            totalSalesUSD,
            totalRealizedPnLARS,
            totalRealizedPnLUSD
        };
    }

    function renderTradeView() {
        const {
            tradeResults,
            totalPurchasesARS,
            totalSalesARS,
            totalPurchasesUSD,
            totalSalesUSD,
            totalRealizedPnLARS,
            totalRealizedPnLUSD
        } = calculateTradesPnL();
        
        if (document.getElementById('tradePurchases')) {
            document.getElementById('tradePurchases').innerText = `${formatCurrencyUSD(totalPurchasesUSD)} | ${formatCurrency(totalPurchasesARS)}`;
        }
        if (document.getElementById('tradeSales')) {
            document.getElementById('tradeSales').innerText = `${formatCurrencyUSD(totalSalesUSD)} | ${formatCurrency(totalSalesARS)}`;
        }
        const pnlElem = document.getElementById('tradePnL');
        if (pnlElem) {
            pnlElem.innerText = `${totalRealizedPnLUSD >= 0 ? '+' : ''}${formatCurrencyUSD(totalRealizedPnLUSD)} | ${totalRealizedPnLARS >= 0 ? '+' : ''}${formatCurrency(totalRealizedPnLARS)}`;
            pnlElem.style.color = totalRealizedPnLUSD >= 0 ? '#10b981' : '#ef4444';
        }
        
        renderTradeLineChart(tradeResults);
        renderTradeCalendar(tradeResults);
        renderTradeHistoryTable(tradeResults);
    }
    window.renderTradeView = renderTradeView;

    function renderTradeLineChart(tradeResults) {
        const ctx = document.getElementById('tradeLineChart')?.getContext('2d');
        if (!ctx) return;
        
        if (tradeChartInstance) {
            tradeChartInstance.destroy();
            tradeChartInstance = null;
        }
        
        if (tradeResults.length === 0) {
            return;
        }
        
        // Group realized P&L USD by date (YYYY-MM-DD)
        const pnlByDate = {};
        tradeResults.forEach(r => {
            const dateStr = r.date.split('T')[0];
            if (r.type === 'sell') {
                pnlByDate[dateStr] = (pnlByDate[dateStr] || 0) + r.realizedPnLUSD;
            }
        });
        
        const sortedDates = Object.keys(pnlByDate).sort();
        
        if (sortedDates.length === 0) {
            const firstTradeDate = tradeResults[0].date.split('T')[0];
            sortedDates.push(firstTradeDate);
            pnlByDate[firstTradeDate] = 0;
        }
        
        let cumulative = 0;
        const dataPoints = [];
        
        sortedDates.forEach(date => {
            cumulative += pnlByDate[date];
            dataPoints.push(cumulative);
        });
        
        tradeChartInstance = new Chart(ctx, {
            type: 'line',
            data: {
                labels: sortedDates,
                datasets: [{
                    label: 'PnL Realizado Acumulado (USD)',
                    data: dataPoints,
                    borderColor: '#3b82f6',
                    backgroundColor: 'rgba(59, 130, 246, 0.1)',
                    fill: true,
                    tension: 0.2
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: true,
                scales: {
                    y: {
                        ticks: {
                            callback: (value) => '$' + value.toLocaleString()
                        }
                    }
                }
            }
        });
    }

    function renderTradeCalendar(tradeResults) {
        const year = currentTradeCalendarDate.getFullYear();
        const month = currentTradeCalendarDate.getMonth();
        const firstDay = new Date(year, month, 1);
        const startDay = firstDay.getDay();
        const daysInMonth = new Date(year, month+1, 0).getDate();
        const grid = document.getElementById('tradeCalendarGrid');
        if (!grid) return;
        
        let html = '<div class="calendar-day-header">Dom</div><div class="calendar-day-header">Lun</div><div class="calendar-day-header">Mar</div><div class="calendar-day-header">Mié</div><div class="calendar-day-header">Jue</div><div class="calendar-day-header">Vie</div><div class="calendar-day-header">Sáb</div>';
        for (let i=0; i<startDay; i++) html += '<div class="calendar-day empty"></div>';
        
        // Group realized PnL USD by day
        const pnlByDay = {};
        tradeResults.forEach(r => {
            if (r.type === 'sell') {
                const dateStr = r.date.split('T')[0];
                pnlByDay[dateStr] = (pnlByDay[dateStr] || 0) + r.realizedPnLUSD;
            }
        });
        
        for (let d=1; d<=daysInMonth; d++) {
            const dateStr = `${year}-${String(month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
            const dayPnL = pnlByDay[dateStr] || 0;
            
            let dayContent = `<div class="day-number">${d}</div>`;
            let dayStyle = '';
            if (dayPnL > 0) {
                dayContent += `<div style="font-size:0.65rem; color:#10b981; font-weight:700;">+$${dayPnL.toFixed(0)}</div>`;
                dayStyle = 'background: rgba(16, 185, 129, 0.1); border: 1px solid rgba(16, 185, 129, 0.3);';
            } else if (dayPnL < 0) {
                dayContent += `<div style="font-size:0.65rem; color:#ef4444; font-weight:700;">-$${Math.abs(dayPnL).toFixed(0)}</div>`;
                dayStyle = 'background: rgba(239, 68, 68, 0.1); border: 1px solid rgba(239, 68, 68, 0.3);';
            }
            
            html += `<div class="calendar-day" data-date="${dateStr}" style="padding:4px; ${dayStyle}">${dayContent}</div>`;
        }
        grid.innerHTML = html;
        
        const monthYearTitle = document.getElementById('tradeCalendarMonthYear');
        if (monthYearTitle) {
            monthYearTitle.innerText = firstDay.toLocaleDateString('es', { month:'long', year:'numeric' });
        }
    }

    function renderTradeHistoryTable(tradeResults) {
        const tbody = document.getElementById('tradeHistoryBody');
        if (!tbody) return;
        
        if (tradeResults.length === 0) {
            tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; color:#94a3b8;">Sin trades registrados.</td></tr>';
            return;
        }
        
        const tableData = [...tradeResults].reverse();
        
        tbody.innerHTML = tableData.map(t => {
            const typeLabel = t.type === 'buy' ? '<span class="type-badge ingreso">Compra</span>' : '<span class="type-badge gasto">Venta</span>';
            const totalVal = t.amount * t.price;
            const totalValFormatted = t.currency === 'USD' ? formatCurrencyUSD(totalVal) : formatCurrency(totalVal);
            
            let pnlCell = '-';
            if (t.type === 'sell') {
                const pnlFormatted = t.currency === 'USD' ? formatCurrencyUSD(t.realizedPnL) : formatCurrency(t.realizedPnL);
                const color = t.realizedPnL >= 0 ? '#10b981' : '#ef4444';
                pnlCell = `<span style="color:${color}; font-weight:600;">${t.realizedPnL >= 0 ? '+' : ''}${pnlFormatted}</span>`;
            }
            
            const priceFormatted = t.currency === 'USD' ? formatCurrencyUSD(t.price) : formatCurrency(t.price);
            
            return `
                <tr>
                    <td>${formatDate(t.date)}</td>
                    <td><strong>${escapeHtml(t.asset)}</strong></td>
                    <td>${typeLabel}</td>
                    <td>${t.amount}</td>
                    <td>${priceFormatted}</td>
                    <td>${totalValFormatted}</td>
                    <td>${pnlCell}</td>
                    <td>
                        <div style="display:flex; gap:4px;">
                            <button class="btn-edit" onclick="editTrade('${t.id}')" style="background:none;border:none;cursor:pointer;color:#3b82f6;"><i class="fas fa-pencil-alt"></i></button>
                            <button class="btn-delete" onclick="deleteTradeHandler('${t.id}')" style="background:none;border:none;cursor:pointer;color:#ef4444;"><i class="fas fa-trash-alt"></i></button>
                        </div>
                    </td>
                </tr>
            `;
        }).join('');
    }

    window.editTrade = (id) => {
        const modal = document.getElementById('tradeModal');
        if (!modal) return;
        
        document.getElementById('tradeModalTitle').innerText = id ? 'Editar Trade' : 'Registrar Trade';
        document.getElementById('tradeId').value = id || '';
        
        if (id) {
            const t = trades.find(tr => tr.id === id);
            if (t) {
                document.getElementById('tradeAsset').value = t.asset;
                document.getElementById('tradeType').value = t.type;
                document.getElementById('tradeAmount').value = t.amount;
                document.getElementById('tradePrice').value = t.price;
                document.getElementById('tradeCurrency').value = t.currency;
                document.getElementById('tradeDate').value = t.date.split('T')[0];
                document.getElementById('tradeNote').value = t.note || '';
            }
        } else {
            document.getElementById('tradeAsset').value = '';
            document.getElementById('tradeType').value = 'buy';
            document.getElementById('tradeAmount').value = '';
            document.getElementById('tradePrice').value = '';
            document.getElementById('tradeCurrency').value = 'USD';
            document.getElementById('tradeDate').value = new Date().toISOString().split('T')[0];
            document.getElementById('tradeNote').value = '';
        }
        openModal('tradeModal');
    };

    window.deleteTradeHandler = (id) => {
        if (confirm('¿Eliminar este registro de trade?')) {
            trades = trades.filter(t => t.id !== id);
            saveToLocalStorage();
            syncToCloud();
            renderTradeView();
            showToast('Trade eliminado', 'success');
        }
    };

    // Soporte para Ctrl+Z (Deshacer eliminación)
    document.addEventListener('keydown', function (e) {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
            if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
            e.preventDefault();
            window.undoLastDelete();
        }
    });

    // Soporte de teclado (solo cuando la calculadora está abierta)
    document.addEventListener('keydown', function (e) {
        const panel = document.getElementById('floatCalcPanel');
        if (!panel || !panel.classList.contains('open')) return;
        // No interferir con inputs de texto
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
        const k = e.key;
        if (k >= '0' && k <= '9')        { e.preventDefault(); window.calcDo(k); }
        else if (k === '+')               { e.preventDefault(); window.calcDo('+'); }
        else if (k === '-')               { e.preventDefault(); window.calcDo('−'); }
        else if (k === '*')               { e.preventDefault(); window.calcDo('×'); }
        else if (k === '/')               { e.preventDefault(); window.calcDo('÷'); }
        else if (k === '%')               { e.preventDefault(); window.calcDo('%'); }
        else if (k === '.')               { e.preventDefault(); window.calcDo('.'); }
        else if (k === 'Enter' || k === '=') { e.preventDefault(); window.calcDo('='); }
        else if (k === 'Backspace')       { e.preventDefault(); window.calcDo('⌫'); }
        else if (k === 'Escape')          { e.preventDefault(); window.toggleCalc(); }
        else if (k === 'Delete')          { e.preventDefault(); window.calcDo('C'); }
    });

    // Inicializar listeners cuando el DOM esté listo
    document.addEventListener('DOMContentLoaded', function () {
        document.getElementById('floatCalcToggle')
            ?.addEventListener('click', window.toggleCalc);
        document.getElementById('floatCalcClose')
            ?.addEventListener('click', window.toggleCalc);
        document.getElementById('floatCalcPanel')
            ?.addEventListener('click', function (e) {
                const btn = e.target.closest('[data-calc]');
                if (btn) window.calcDo(btn.dataset.calc);
            });
            
        document.getElementById('modalCalcToggle')
            ?.addEventListener('click', window.toggleModalCalc);
        document.getElementById('modalCalcGrid')
            ?.addEventListener('click', function (e) {
                const btn = e.target.closest('[data-mcalc]');
                if (btn) window.modalCalcDo(btn.dataset.mcalc);
            });
        document.getElementById('modalCalcUseBtn')
            ?.addEventListener('click', function () {
                const val = parseFloat(modalCalcCurr);
                if (!isNaN(val)) {
                    document.getElementById('amount').value = val;
                }
                document.getElementById('modalCalcPanel').style.display = 'none';
            });

        document.getElementById('dashboardMonthSelect')?.addEventListener('change', () => {
            renderDashboard();
        });
        document.getElementById('clearDashboardMonth')?.addEventListener('click', () => {
            const input = document.getElementById('dashboardMonthSelect');
            if (input) input.value = '';
            renderDashboard();
        });
    });
})();
