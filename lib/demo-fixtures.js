const NOW = "2026-12-20T10:00:00.000Z";
const ago = (days) => new Date(Date.parse(NOW) - days * 86400000).toISOString();

const positions = [
  { t212Ticker:"AAPL_US_EQ",short:"AAPL",label:"Apple Inc.",tvSymbol:"NASDAQ:AAPL",yahooTicker:"AAPL",newsQuery:"Apple Inc.",quantity:8,averagePrice:178.4,currentPrice:201.25,ppl:182.8,fxPpl:12.4,currency:"USD",frontend:"DEMO" },
  { t212Ticker:"MSFT_US_EQ",short:"MSFT",label:"Microsoft Corporation",tvSymbol:"NASDAQ:MSFT",yahooTicker:"MSFT",newsQuery:"Microsoft",quantity:5,averagePrice:390,currentPrice:427.6,ppl:188,fxPpl:9.2,currency:"USD",frontend:"DEMO" },
  { t212Ticker:"VWCE_DE_EQ",short:"VWCE",label:"Vanguard FTSE All-World",tvSymbol:"XETR:VWCE",yahooTicker:"VWCE.DE",newsQuery:"Vanguard FTSE All-World",quantity:20,averagePrice:119.2,currentPrice:132.8,ppl:272,fxPpl:0,currency:"EUR",frontend:"DEMO" },
  { t212Ticker:"SAN_ES_EQ",short:"SAN",label:"Banco Santander",tvSymbol:"BME:SAN",yahooTicker:"SAN.MC",newsQuery:"Banco Santander",quantity:250,averagePrice:4.15,currentPrice:4.82,ppl:167.5,fxPpl:0,currency:"EUR",frontend:"DEMO" },
  { t212Ticker:"NESN_CH_EQ",short:"NESN",label:"Nestlé",tvSymbol:"SIX:NESN",yahooTicker:"NESN.SW",newsQuery:"Nestlé",quantity:15,averagePrice:91,currentPrice:86.5,ppl:-67.5,fxPpl:0,currency:"CHF",frontend:"DEMO" },
  { t212Ticker:"O_US_EQ",short:"O",label:"Realty Income",tvSymbol:"NYSE:O",yahooTicker:"O",newsQuery:"Realty Income",quantity:30,averagePrice:54,currentPrice:58.3,ppl:129,fxPpl:3.1,currency:"USD",frontend:"DEMO" }
];

const dividends = [
  { id:"demo-div-001",ticker:"AAPL_US_EQ",short:"AAPL",paidOn:ago(18),dateTime:ago(18),currency:"USD",grossAmount:2.4,withholdingTax:0.36,netAmount:2.04,amount:2.04,amountInEuro:1.88 },
  { id:"demo-div-002",ticker:"O_US_EQ",short:"O",paidOn:ago(35),dateTime:ago(35),currency:"USD",grossAmount:7.95,withholdingTax:1.19,netAmount:6.76,amount:6.76,amountInEuro:6.22 },
  { id:"demo-div-003",ticker:"SAN_ES_EQ",short:"SAN",paidOn:ago(60),dateTime:ago(60),currency:"EUR",grossAmount:18.75,withholdingTax:3.56,netAmount:15.19,amount:15.19,amountInEuro:15.19 }
];
const transactions = [
  { id:"demo-tx-001",type:"DEPOSIT",amount:5000,originalAmount:5000,currency:"EUR",originalCurrency:"EUR",convertedAmount:5000,baseCurrency:"EUR",fxRate:1,fxSource:"account_base",dateTime:ago(320) },
  { id:"demo-tx-002",type:"DEPOSIT",amount:3500,originalAmount:3500,currency:"EUR",originalCurrency:"EUR",convertedAmount:3500,baseCurrency:"EUR",fxRate:1,fxSource:"account_base",dateTime:ago(250) },
  { id:"demo-tx-003",type:"DEPOSIT",amount:2500,originalAmount:2500,currency:"EUR",originalCurrency:"EUR",convertedAmount:2500,baseCurrency:"EUR",fxRate:1,fxSource:"account_base",dateTime:ago(180) },
  { id:"demo-tx-004",type:"DEPOSIT",amount:4000,originalAmount:4000,currency:"EUR",originalCurrency:"EUR",convertedAmount:4000,baseCurrency:"EUR",fxRate:1,fxSource:"account_base",dateTime:ago(90) },
  { id:"demo-tx-005",type:"WITHDRAW",amount:-500,originalAmount:-500,currency:"EUR",originalCurrency:"EUR",convertedAmount:-500,baseCurrency:"EUR",fxRate:1,fxSource:"account_base",dateTime:ago(40) }
];
const orders = [
  { id:"demo-order-001",ticker:"VWCE_DE_EQ",short:"VWCE",type:"BUY",status:"FILLED",quantity:5,filledQuantity:5,price:128.4,averagePrice:128.4,amount:642,dateTime:ago(12),currency:"EUR" },
  { id:"demo-order-002",ticker:"AAPL_US_EQ",short:"AAPL",type:"BUY",status:"FILLED",quantity:2,filledQuantity:2,price:194.2,averagePrice:194.2,amount:388.4,dateTime:ago(25),currency:"USD" },
  { id:"demo-order-003",ticker:"SAN_ES_EQ",short:"SAN",type:"BUY",status:"FILLED",quantity:50,filledQuantity:50,price:4.62,averagePrice:4.62,amount:231,dateTime:ago(42),currency:"EUR" }
];

const history = {
  orders, dividends, transactions,
  truncated:false, transactionsTruncated:false,
  truncatedSections:{orders:false,dividends:false,transactions:false},
  pendingConversionCount:0,
  oldestRecordAt:ago(320), errors:[]
};

const cash = { free:1245.8,invested:22000,total:24860.45,ppl:2860.45,result:412.18,blocked:0 };
const account = { currency:"EUR",availableToTrade:cash.free,investedValue:cash.invested,totalValue:cash.total,unrealizedPnl:cash.ppl,missingFields:[],dataStatus:"complete" };
const composition = {
  baseCurrency:"EUR",valuationStatus:"complete",totalValue:24860.45,investedValue:23614.65,
  concentration:{hhi:0.19,top1WeightPct:19.4,top5WeightPct:82.1},
  byInstrumentType:[{label:"Acciones",positions:4,value:12120,weightPct:51.1},{label:"ETF",positions:1,value:6640,weightPct:28.1},{label:"REIT",positions:1,value:3600,weightPct:15.2}],
  byCurrency:[{label:"USD",positions:3,value:11200,weightPct:47.4},{label:"EUR",positions:2,value:7600,weightPct:32.2},{label:"CHF",positions:1,value:4814.65,weightPct:20.4}],
  topHoldings:positions.map(p=>({name:p.label,t212Ticker:p.short,value:p.quantity*p.currentPrice,weightPct:(p.quantity*p.currentPrice/23614.65)*100}))
};
const intelPositions=positions.map(p=>({
  ticker:p.t212Ticker,short:p.short,name:p.label,quantity:p.quantity,currency:p.currency,
  currentPrice:p.currentPrice,averagePrice:p.averagePrice,currentValue:p.quantity*p.currentPrice,
  unrealizedPnl:p.ppl,fxPnl:p.fxPpl,weightPct:(p.quantity*p.currentPrice/23614.65)*100,
  instrumentType:p.short==="VWCE"?"ETF":p.short==="O"?"REIT":"EQUITY"
}));
const snapshots=Array.from({length:45},(_,i)=>{
 const d=45-i, total=21800+(45-i)*68+Math.sin(i/3)*280;
 return {id:"demo-snap-"+i,capturedAt:ago(d),bucketAt:ago(d),snapshotDate:ago(d).slice(0,10),cadenceMode:"demo",baseCurrency:"EUR",portfolioValue:Number(total.toFixed(2)),cashBalance:1245.8,investedValue:Number((total-1245.8).toFixed(2)),unrealizedPnl:Number((total-22000).toFixed(2)),total:Number(total.toFixed(2)),dataStatus:"complete",source:"demo"};
});
const dailyPositions=positions.map(p=>({ticker:p.t212Ticker,short:p.short,name:p.label,quantity:p.quantity,currency:p.currency,price:p.currentPrice,value:p.quantity*p.currentPrice,pnl:p.ppl,weightPct:(p.quantity*p.currentPrice/23614.65)*100}));

function json(body,status=200){return Response.json(body,{status,headers:{"Cache-Control":"no-store","X-AetherTerm-Demo":"synthetic-data"}})}
export function demoApiResponse(request){
 const url=new URL(request.url),path=url.pathname,method=request.method.toUpperCase(),q=url.searchParams;
 if(method!=="GET") return json({error:"Acción desactivada en modo demostración. No se realizan cambios ni operaciones."},403);
 if(path==="/api/auth/login"||path.startsWith("/api/auth/")) return json({error:"La autenticación está desactivada en la demo pública."},404);
 if(path==="/api/cron-snapshots") return json({error:"Cron desactivado en la demo."},404);
 if(path==="/api/integrations/status") return json({gemini:{configured:false},snapshots:{databaseConfigured:false,configured:false,stableIdentityConfigured:false,identityMode:"demo"},trading212:{configured:true,environment:"DEMO",demo:true}});
 if(path==="/api/t212"){
   if(q.get("section")==="history"){
     const name=q.get("name");
     return json({connected:true,env:"demo",name,items:name==="orders"?orders:name==="dividends"?dividends:transactions,nextCursor:null,done:true,pagesFetched:1,duplicatesRemoved:0,oldestRecordAt:history.oldestRecordAt,truncated:false,statusCode:200,retryable:false,retryAfterSeconds:null,error:null,syncedAt:NOW});
   }
   return json({connected:true,env:"demo",currency:"EUR",cash,dataStatus:"complete",missingFields:[],positions,pendingOrders:[],history,syncedAt:NOW});
 }
 if(path==="/api/portfolio-intelligence") return json({connected:true,environment:"demo",fetchedAt:NOW,cached:true,dataStatus:"complete",account,positionDataStatus:"complete",positionMissingFields:[],instrumentMetadataStatus:"demo",reconciliationStatus:"matched",reconciliationDifference:0,composition,positions:intelPositions});
 if(path==="/api/snapshots") return json({configured:false,identityMode:"demo",stableIdentityConfigured:false,period:q.get("period")||"1m",limit:Number(q.get("limit")||5000),offset:Number(q.get("offset")||0),hasMore:false,snapshots});
 if(path==="/api/position-snapshots"){
   const selected=snapshots[0];
   return json({configured:true,ready:true,migrationRequired:false,identityMode:"demo",stableIdentityConfigured:false,snapshots,selectedSnapshot:{...selected,positionCount:positions.length,reportedInvestedValue:23614.65},positions:dailyPositions,hasMore:false});
 }
 if(path==="/api/quote"){
   const symbol=q.get("symbol")||"OANDA:XAUUSD",ticker=q.get("ticker")||"DEMO";
   const price=symbol.includes("XAU")?2650:symbol.includes("AAPL")?201.25:symbol.includes("MSFT")?427.6:symbol.includes("SAN")?4.82:132.8;
   const historyRows=Array.from({length:30},(_,i)=>({date:ago(29-i),close:Number((price*(0.94+i*0.002+Math.sin(i/2)*0.008)).toFixed(3)),open:Number((price*(0.94+i*0.002)).toFixed(3)),high:Number((price*(0.95+i*0.002)).toFixed(3)),low:Number((price*(0.93+i*0.002)).toFixed(3)),volume:100000+i*1200}));
   return json({symbol,yahooTicker:ticker,range:q.get("range")||"5d",interval:q.get("interval")||"1d",price,prevClose:price*.992,changePct:0.8,currency:"EUR",fxToEur:1,fxFallback:false,updatedAt:NOW,history:historyRows});
 }
 if(path==="/api/resolve"){
   const raw=q.get("q")||q.get("symbol")||"";
   const upper=raw.toUpperCase().replace(/^.*:/,"");
   const known={AAPL:["NASDAQ:AAPL","AAPL","Apple Inc."],MSFT:["NASDAQ:MSFT","MSFT","Microsoft"],SAN:["BME:SAN","SAN.MC","Banco Santander"],VWCE:["XETR:VWCE","VWCE.DE","Vanguard FTSE All-World"],GOLD:["OANDA:XAUUSD","GC=F","Oro"]};
   const row=known[upper]||[raw.includes(":")?raw:"NASDAQ:"+upper,upper,raw];
   return json({query:raw,tvSymbol:row[0],yahooTicker:row[1],name:q.get("name")||row[2],currency:"EUR",candidates:[],resolvedFrom:"demo"});
 }
 if(path==="/api/news") return json({items:[
  {title:"Los mercados europeos mantienen la atención en los tipos",description:"Resumen de demostración de la sesión europea.",url:"#",publishedAt:NOW,source:"AetherTerm Demo"},
  {title:"La tecnología global concentra el interés inversor",description:"Contenido ilustrativo para probar el panel de noticias.",url:"#",publishedAt:ago(1),source:"AetherTerm Demo"}
 ]});
 if(path==="/api/analyze") return json({error:"La inteligencia artificial está desactivada en la demo pública.",items:[]},403);
 return json({error:"Endpoint no disponible en modo demostración."},404);
}
