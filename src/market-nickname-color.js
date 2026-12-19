export const NICK_COLORS=Object.freeze({
 "nick-petrol":{label:"Alpenpetrol",hex:"#175568"},
 "nick-fir":{label:"Tannengrün",hex:"#28543c"},
 "nick-plum":{label:"Aubergine",hex:"#633e69"},
});
export const nickColorFor=p=>Object.hasOwn(NICK_COLORS,p?.market_nickname_color)?NICK_COLORS[p.market_nickname_color]:null;
export const nickColorProps=p=>nickColorFor(p)?{"data-ec-nick-color":p.market_nickname_color}:{};
