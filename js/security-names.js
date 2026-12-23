// Tickers of well-known US securities by the name a broker writes, so a statement without tickers can still be read offline.
// The name is a hint: the import preview shows every ticker taken from here, and the user can change it.
const LIST = `AAPL Apple|ABBV AbbVie|ABNB Airbnb|ABT Abbott Laboratories|ACHR Archer Aviation|ADBE Adobe;Adobe Systems|ADMA Adma Biologics|AEVA Aeva|AFRM Affirm
AI C3.ai|ALAB Astera Labs|ALLT Allot;Allot Communications|AMAT Applied Materials|AMD Advanced Micro Devices|AMGN Amgen|AMZN Amazon;Amazon.com;אמאזון|ANET Arista Networks;Arista|APP Applovin|ARKK Ark Innovation Etf|ARM Arm
ASML Asml|ASTS Ast Spacemobile|AVGO Broadcom|AXP American Express|BA Boeing|BABA Alibaba;Alibaba Group|BAC Bank Of America|BBAI Bigbear.ai|BE Bloom Energy|BIDU Baidu|BLK Blackrock|BMNR Bitmine Immersion|BMY Bristol Myers Squibb;Bristol-Myers Squibb
BRK.B Berkshire Hathaway|BX Blackstone|C Citigroup|CAT Caterpillar|CCL Carnival|CELH Celsius|CHKP Check Point Software;Check Point|CMG Chipotle Mexican Grill|COIN Coinbase;Coinbase Global|COST Costco;Costco Wholesale|CRM Salesforce;Salesforce.com
CRSP Crispr Therapeutics|CRWD Crowdstrike|CRWV Coreweave|CSCO Cisco Systems;Cisco|CVNA Carvana|CVX Chevron|CYBR Cyberark Software|DAL Delta Air Lines|DDOG Datadog|DELL Dell|DIA Spdr Dow Jones Industrial Average Etf Trust|DIS Walt Disney;Disney
DKNG Draftkings|DUOL Duolingo|ELF Elf Beauty;E.l.f. Beauty|ENPH Enphase Energy|ESLT Elbit Systems|ETSY Etsy|F Ford Motor|FSLR First Solar|FUTU Futu|FVRR Fiverr International;Fiverr|GD General Dynamics|GE General Electric;Ge Aerospace|GEV Ge Vernova
GLBE Global-E Online|GLD Spdr Gold Trust;Spdr Gold Shares|GM General Motors|GME Gamestop|GOOGL Alphabet;Google|GS Goldman Sachs;Goldman Sachs Group|HD Home Depot|HIMS Hims & Hers Health|HOOD Robinhood Markets;Robinhood|IBIT Ishares Bitcoin Trust;Ishares Bitcoin Trust Etf
IBM International Business Machines|INTC Intel|INTU Intuit|IONQ Ionq|IREN Iren|ISRG Intuitive Surgical|IVV Ishares Core S&p 500 Etf|IWM Ishares Russell 2000 Etf|JNJ Johnson & Johnson|JOBY Joby Aviation|JPM Jpmorgan Chase|KO Coca-Cola;Coca Cola|LCID Lucid
LLY Eli Lilly;Lilly Eli|LMND Lemonade|LMT Lockheed Martin|LOW Lowes;Lowe's|LRCX Lam Research|LULU Lululemon Athletica|MA Mastercard|MAGS Roundhill Magnificent Seven Etf|MARA Mara;Marathon Digital|MBLY Mobileye Global;Mobileye|MCD Mcdonalds;Mcdonald's|MDB Mongodb
MELI Mercadolibre|META Meta Platforms;Facebook|METD Direxion Daily Meta Bear 1x Etf|MNDY Monday.com|MRK Merck|MRNA Moderna|MRVL Marvell Technology|MS Morgan Stanley|MSFT Microsoft|MSTR Microstrategy;Strategy|MU Micron Technology;Micron
NBIS Nebius Group;Nebius|NEE Nextera Energy|NET Cloudflare|NFLX Netflix|NIO Nio|NKE Nike|NNE Nano Nuclear Energy|NOW Servicenow|NVDA Nvidia|NVO Novo Nordisk|OKLO Oklo|ONDS Ondas|ORCL Oracle|OXY Occidental Petroleum|PANW Palo Alto Networks|PATH Uipath
PEP Pepsico|PFE Pfizer|PG Procter & Gamble|PINS Pinterest|PLTR Palantir Technologies;Palantir|PLUG Plug Power|PYPL Paypal|QBTS D-Wave Quantum|QCOM Qualcomm|QQQ Invesco Qqq Trust;Invesco Qqq|QUBT Quantum Computing|RBLX Roblox|RDDT Reddit|RGTI Rigetti Computing
RIOT Riot Platforms|RIVN Rivian Automotive;Rivian|RKLB Rocket Lab;Rocket Lab Usa|ROKU Roku|RTX Rtx;Raytheon Technologies|S Sentinelone|SANA Sana Biotechnology|SBUX Starbucks|SCHD Schwab Us Dividend Equity Etf|SEDG Solaredge Technologies;Solaredge|SENS Senseonics
SHOP Shopify|SLV Ishares Silver Trust|SMCI Super Micro Computer|SMH Vaneck Semiconductor Etf|SMR Nuscale Power|SMTC Semtech|SNAP Snap|SNOW Snowflake|SOFI Sofi Technologies;Sofi|SOUN Soundhound Ai|SOXL Direxion Daily Semiconductor Bull 3x Shares
SOXS Direxion Daily Semiconductor Bear 3x Shares|SPOT Spotify Technology;Spotify|SPY Spdr S&p 500 Etf Trust;Spdr S&p 500|SQQQ Proshares Ultrapro Short Qqq|T At&t|TEM Tempus Ai|TEVA Teva Pharmaceutical Industries;Teva|TGT Target|TGTX Tg Therapeutics|TIGR Up Fintech
TQQQ Proshares Ultrapro Qqq|TSDD Graniteshares 2x Short Tsla Daily Etf|TSLA Tesla;Tesla Motors|TSLL Direxion Daily Tsla Bull 2x Shares|TSM Taiwan Semiconductor Manufacturing;Taiwan Semiconductor|TTD Trade Desk|TXN Texas Instruments|U Unity Software
UBER Uber Technologies;Uber|UNH Unitedhealth;Unitedhealth Group|UPS United Parcel Service|UPST Upstart|V Visa|VOO Vanguard S&p 500 Etf|VRT Vertiv|VST Vistra|VTI Vanguard Total Stock Market Etf|VZ Verizon;Verizon Communications|WDAY Workday|WFC Wells Fargo
WIX Wix.com|WMT Walmart|XOM Exxon Mobil|XPEV Xpeng|ZETA Zeta Global|ZIM Zim Integrated Shipping Services;Zim|ZM Zoom Video Communications;Zoom|ZS Zscaler`;

// Words that say what kind of company it is, not which one, left out from the end of a name.
const TAIL = /[\s,.]+(inc|incorporated|corp|corporation|co|company|ltd|limited|plc|nv|n\.v|sa|s\.a|se|ag|holdings?|adr|ads|class [a-c]|cl [a-c]|common stock|ordinary shares|new|the|technologies inc)\.?$/;
export function plainName(name) {
  let s = String(name ?? '').toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim().replace(/^the /, ''), was;
  do { was = s; s = s.replace(TAIL, '').replace(/[\s,.]+$/, ''); } while (s !== was);
  return s;
}
const BY_NAME = new Map(LIST.split(/[|\n]/).flatMap(x => { const at = x.indexOf(' '); return x.slice(at + 1).split(';').map(n => [plainName(n), x.slice(0, at)]); }));
export const tickerOfName = name => BY_NAME.get(plainName(name)) || '';
