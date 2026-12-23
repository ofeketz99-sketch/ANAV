// The papers the training draws from: big and well traded companies in the US, winners and losers alike.
// SYMBOL|name|the company's number at the SEC (for its reports)|first year with prices. The numbers were checked against the SEC on 2026-12-23.
const LIST = `
AA|Alcoa|1675149|1962;AAPL|Apple|320193|1980;ABBV|AbbVie|1551152|2013;ABNB|Airbnb|1559720|2020;ADBE|Adobe|796343|1986;AMAT|Applied Materials|6951|1980;
AMC|AMC Entertainment|1411579|2013;AMD|Advanced Micro Devices|2488|1980;AMGN|Amgen|318154|1983;AMZN|Amazon.com|1018724|1997;APA|APA|1841666|1979;
AVGO|Broadcom|1730168|2009;AXP|American Express|4962|1972;BA|Boeing|12927|1962;BAC|Bank of America|70858|1973;BBY|Best Buy|764478|1985;BIIB|Biogen|875045|1991;
BMY|Bristol-Myers Squibb|14272|1972;BYND|Beyond Meat|1655210|2019;C|Citigroup|831001|1977;CAT|Caterpillar|18230|1962;CCL|Carnival|815097|1987;CHWY|Chewy|1766502|2019;
CLF|Cleveland-Cliffs|764065|1973;CMCSA|Comcast|1166691|1980;CMG|Chipotle Mexican Grill|1058090|2006;COIN|Coinbase Global|1679788|2021;COP|ConocoPhillips|1163165|1981;
COST|Costco Wholesale|909832|1986;CRM|Salesforce|1108524|2004;CROX|Crocs|1334036|2006;CRWD|CrowdStrike|1535527|2019;CSCO|Cisco Systems|858877|1990;
CVS|CVS Health|64803|1973;CVX|Chevron|93410|1962;DAL|Delta Air Lines|27904|2007;DD|DuPont de Nemours|1666700|1972;DDOG|Datadog|1561550|2019;DE|Deere|315189|1972;
DECK|Deckers Outdoor|910521|1993;DELL|Dell Technologies|1571996|2016;DIS|Walt Disney|1744489|1962;DOCU|DocuSign|1261333|2018;DOW|Dow|1751788|2019;
DPZ|Domino's Pizza|1286681|2004;DVN|Devon Energy|1090012|1985;EBAY|eBay|1065088|1998;ENPH|Enphase Energy|1463101|2012;ETSY|Etsy|1370637|2015;F|Ford Motor|37996|1972;
FCX|Freeport-McMoRan|831259|1995;FDX|FedEx|1048911|1978;FSLR|First Solar|1274494|2006;GE|GE Aerospace|40545|1962;GILD|Gilead Sciences|882095|1992;
GIS|General Mills|40704|1980;GM|General Motors|1467858|2010;GME|GameStop|1326380|2002;GOOGL|Alphabet|1652044|2004;GS|Goldman Sachs Group|886982|1999;
HAL|Halliburton|45012|1972;HD|Home Depot|354950|1981;HON|Honeywell International|773840|1962;HOOD|Robinhood Markets|1783879|2021;HPQ|HP|47217|1962;
IBM|International Business Machines|51143|1962;INTC|Intel|50863|1980;JNJ|Johnson & Johnson|200406|1962;JPM|JPMorgan Chase|19617|1980;KHC|Kraft Heinz|1637459|2015;
KO|Coca-Cola|21344|1962;KSS|Kohl's|885639|1992;LLY|Eli Lilly|59478|1972;LMT|Lockheed Martin|936468|1962;LOW|Lowe's Companies|60667|1980;LRCX|Lam Research|707549|1984;
LULU|lululemon athletica|1397187|2007;LUV|Southwest Airlines|92380|1980;LVS|Las Vegas Sands|1300514|2004;LYFT|Lyft|1759509|2019;M|Macy's|794367|1992;
MA|Mastercard|1141391|2006;MAR|Marriott International|1048286|1998;MCD|McDonald's|63908|1966;META|Meta Platforms|1326801|2012;MGM|MGM Resorts International|789570|1988;
MMM|3M|66740|1962;MO|Altria Group|764180|1962;MRK|Merck|310158|1962;MRNA|Moderna|1682852|2018;MRVL|Marvell Technology|1835632|2000;MS|Morgan Stanley|895421|1993;
MSFT|Microsoft|789019|1986;MU|Micron Technology|723125|1984;NEM|Newmont|1164727|1980;NET|Cloudflare|1477333|2019;NFLX|Netflix|1065280|2002;NKE|NIKE|320187|1980;
NOW|ServiceNow|1373715|2012;NUE|Nucor|73309|1980;NVDA|NVIDIA|1045810|1999;ON|ON Semiconductor|1097864|2000;ORCL|Oracle|1341439|1986;OXY|Occidental Petroleum|797468|1981;
PANW|Palo Alto Networks|1327567|2012;PEP|PepsiCo|77476|1972;PFE|Pfizer|78003|1972;PG|Procter & Gamble|80424|1962;PINS|Pinterest|1506293|2019;
PLTR|Palantir Technologies|1321655|2020;PLUG|Plug Power|1093691|1999;PM|Philip Morris International|1413329|2008;PTON|Peloton Interactive|1639825|2019;
PYPL|PayPal|1633917|2015;QCOM|QUALCOMM|804328|1991;RCL|Royal Caribbean Cruises|884887|1993;RIVN|Rivian Automotive|1874178|2021;RTX|RTX|101829|1962;
SBUX|Starbucks|829224|1992;SCHW|Charles Schwab|316709|1987;SEDG|SolarEdge Technologies|1419612|2015;SHOP|Shopify|1594805|2015;SLB|SLB|87347|1981;SNAP|Snap|1564408|2017;
SNOW|Snowflake|1640147|2020;SOFI|SoFi Technologies|1818874|2021;STX|Seagate Technology|1137789|2002;T|AT&T|732717|1983;TDOC|Teladoc Health|1477449|2015;
TGT|Target|27419|1973;TSLA|Tesla|1318605|2010;TTD|Trade Desk|1671933|2016;TXN|Texas Instruments|97476|1972;UAL|United Airlines|100517|2006;
UBER|Uber Technologies|1543151|2019;UNH|UnitedHealth Group|731766|1984;UPS|United Parcel Service|1090727|1999;V|Visa|1403161|2008;VLO|Valero Energy|1035002|1982;
VZ|Verizon Communications|732712|1983;W|Wayfair|1616707|2014;WDC|Western Digital|106040|1978;WFC|Wells Fargo|72971|1972;WMT|Walmart|104169|1972;
WYNN|Wynn Resorts|1174922|2002;XYZ|Block|1512673|2015;YUM|Yum! Brands|1041061|1997;ZM|Zoom Communications|1585521|2019;`;

export const PAPERS = LIST.split(';').map(x => x.trim()).filter(Boolean).map(x => { const [symbol, name, cik, since] = x.split('|'); return { symbol, name, cik, since: Number(since) }; });
