"use strict";(self.webpackChunk_N_E=self.webpackChunk_N_E||[]).push([[1385],{83766:(t,e,r)=>{r.d(e,{ZD:()=>g,mj:()=>u,printWebBill:()=>h});var a=r(3290),o=r(38434),n=r(30283),i=r(74190),l=r(72645),d=r(40980);r(55655);var s=r(8509),p=r(83749),c=r(58487),m=r(65287);function g(t){return String(t??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")}function b(t,e){return t?"ltr"===t.direction&&"rtl"===e?`<span class="ltr" dir="ltr">${g(t.text)}</span>`:g(t.text):""}async function h(t,e,r={},a){let n,i,l=void 0===a?window.open("","_blank","width=800,height=600"):a;if(!l&&"u"<typeof document)throw o.Ay.error("Please allow popups to print bills"),Error("Popup window was blocked by browser");try{let a=r.languages??await (0,s.zR)(r.language);n=(await (0,s.OG)(a)).map(t=>({field:"receipt language",text:t,message:`Receipt language "${t}" could not be loaded, so English labels were used. Check the locale bundle and retry.`,kind:"locale"})),i=u(t,e,{...r,languages:a})}catch(t){throw l&&!l.closed&&l.close(),t}if(!l){var d;return await (d=i,new Promise((t,e)=>{let r=document.createElement("iframe");r.setAttribute("aria-hidden","true"),r.style.cssText="position:fixed;right:0;bottom:0;width:0;height:0;border:0;";let a=()=>{r.parentNode&&r.parentNode.removeChild(r)};r.onload=()=>{try{let e=r.contentWindow;if(!e)throw Error("Print frame is unavailable");e.addEventListener("afterprint",a),e.focus(),e.print(),setTimeout(a,6e4),t()}catch(t){a(),e(t instanceof Error?t:Error(String(t)))}},r.srcdoc=d,document.body.appendChild(r)})),n}if(l.closed)throw Error("Print window was closed before receipt could be printed");return new Promise((t,e)=>{let r=!1,a=null,n=o=>{r||(r=!0,a&&(clearInterval(a),a=null),o?(l.closed||l.close(),e(o)):t())},d=()=>{if(!r)try{if(l.closed)return void n(Error("Print window was closed before receipt could be printed"));l.addEventListener?.("afterprint",()=>{l.closed||l.close()}),l.print(),n()}catch(t){console.error("Failed to trigger print on window:",t),o.Ay.error("Failed to open print dialog"),n(t instanceof Error?t:Error(String(t)))}};try{if(l.document.open(),l.document.write(i),l.document.close(),"complete"===l.document.readyState)d();else{l.onload=()=>{d()};let t=0;a=setInterval(()=>{t+=50,l.closed?n(Error("Print window was closed before receipt could be printed")):("complete"===l.document.readyState||t>=3e3)&&d()},50)}}catch(t){console.error("Failed to write receipt to print window:",t),o.Ay.error("Failed to open print dialog"),n(t instanceof Error?t:Error(String(t)))}}).then(()=>n)}function u(t,e,r={}){var o,h;let{paperSize:y="thermal58",includeTaxId:f=!1,taxRegistrationNumber:v,address:N,phone:k,footerNote:S,businessName:C,showBusinessName:T=!0,showLogo:z=!1,receiptLogo:I,receiptLogoRaster:_,showTaxBreakdown:E=!0,showCustomerName:B=!0,showCustomerPhone:L=!0,deliveryShowCustomerPhoneAlways:P,showTableNumber:j=!0,isReprint:D=!1,trimDecimals:O=!1}=r,A=(h=r).languages??(0,s.Si)(h.language),F=A[0],M=(0,s.Zt)(t,e,{columns:r.columns??(0,i.Ij)("thermal80"===y?80:58),businessName:T?C??e.business_name:void 0,address:N,phone:k,footerNote:S,taxRegistrationNumber:v,includeTaxId:f&&!!v,taxIdLabel:(o=e.country,o?.toUpperCase()==="IR"?(0,s.wv)("receipt.economicCode",F):(0,n.jM)(o??"")?.taxIdLabel||"Tax ID"),showBusinessName:T,showLogo:z,receiptLogo:I,receiptLogoRaster:_,showTaxBreakdown:E,showCustomerName:B,showCustomerPhone:L,deliveryShowCustomerPhoneAlways:P,showTableNumber:j,showLargeOrderNumber:r.showLargeOrderNumber,isReprint:D,trimDecimals:O,languages:A}),R=M.direction.base,H=c.Yj[F]?.locale??F,Y=(0,m.gd)(M,"business-header"),J=(0,m.gd)(M,"document-meta"),K=(0,m.gd)(M,"customer"),U=(0,m.gd)(M,"item-table"),q=(0,m.gd)(M,"tax-breakdown"),G=(0,m.gd)(M,"totals"),W=(0,m.gd)(M,"payments"),Z=(0,m.gd)(M,"message"),Q=x(J?.table?.label,"pos.tableLabel",F),V={billNumber:x(J?.billNumberLabel,"receipt.billNumber",F),date:x(J?.dateLabel,"receipt.date",F),table:Q.replace("{name}","").replace(/[:：]\s*$/,"").trim(),customer:x(K?.nameLabel,"pos.customer",F),customerNo:x(K?.phoneLabel,"print.numberShort",F),deliveryAddress:x(K?.addressLabel,"print.deliverySlip.address",F),rate:U?.header.rate.primary??(0,s.wv)("receipt.rate",F),totalTax:w(G?.tax?.label,"pos.tax","receipt.totalTax",F),deliveryCharge:w(G?.deliveryCharge?.label,"pos.delivery","receipt.deliveryCharge",F),packagingCharge:x(G?.packagingCharge?.label,"pos.packaging",F),grandTotal:w(G?.grandTotal?.label,"print.grandTotal","receipt.grandTotal",F),taxDetails:q?.heading.primary??(0,s.wv)("receipt.taxDetails",F),paymentsHeader:W?.heading.primary??(0,s.wv)("receipt.payments",F),thankYou:w(Z?.thankYou,"print.thankYouShort","receipt.thankYou",F),taxIncluded:Z?.taxIncluded.primary??(0,s.wv)("receipt.taxIncluded",F),printBill:(0,s.wv)("receipt.printBill",F)},X=V.billNumber,tt=function(t,e){let r=(0,l.AC)(e),a=`
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: -apple-system, 'Segoe UI', Tahoma, 'Noto Naskh Arabic', 'Noto Sans Bengali', 'Vrinda', 'Bangla Sangam MN', 'Noto Sans Devanagari', 'Nirmala UI', 'Kohinoor Devanagari', 'Devanagari Sangam MN', 'Noto Sans Gurmukhi', 'Raavi', 'Kohinoor Gurmukhi', 'Gurmukhi Sangam MN', 'Noto Sans Telugu', 'Kohinoor Telugu', 'Telugu Sangam MN', 'Noto Sans Tamil', 'Latha', 'Tamil Sangam MN', 'Noto Sans Thai', 'Leelawadee UI', Thonburi, 'PingFang SC', 'Microsoft YaHei', 'Noto Sans CJK SC', 'Hiragino Sans', 'Yu Gothic', 'Meiryo', 'Noto Sans CJK JP', 'Noto Sans JP', 'Helvetica Neue', Arial, sans-serif; font-size: 13px; font-weight: 600; line-height: 1.4; color: #000; }
    body:lang(zh-TW) { font-family: -apple-system, 'Segoe UI', Tahoma, 'Noto Naskh Arabic', 'PingFang TC', 'Microsoft JhengHei', 'Noto Sans CJK TC', 'Noto Sans TC', 'Helvetica Neue', Arial, sans-serif; }
    .bill-container { max-width: 100%; margin: 0 auto; color: #000; }
    .reprint-banner { text-align: center; font-size: 20px; font-weight: 700; letter-spacing: 2px; color: #000; border: 2px solid #000; padding: 6px; margin-bottom: 12px; }
    .online-order-banner { text-align: center; font-size: 18px; font-weight: 700; letter-spacing: 1px; color: #000; border: 2px solid #000; padding: 6px; margin-bottom: 12px; }
    .online-order-banner .online-order-detail { font-size: 13px; font-weight: 600; letter-spacing: normal; margin-top: 2px; color: #000; }
    .header { text-align: center; margin-bottom: 12px; padding-bottom: 8px; color: #000; border-bottom: 1px solid #000; }
    .receipt-logo { max-width: 80%; max-height: 120px; object-fit: contain; margin: 0 auto 8px auto; display: block; }
    .header h1 { font-size: 20px; font-weight: 700; margin-bottom: 4px; color: #000; }
    .bill-details { margin-bottom: 12px; color: #000; }
    .bill-details table { width: 100%; }
    .items-table { width: 100%; border-collapse: collapse; margin-bottom: 12px; color: #000; }
    .items-table th, .items-table td { padding: 6px; border-bottom: 1px solid #000; text-align: start; color: #000; }
    .items-table th { background: transparent; font-weight: 700; color: #000; }
    .tax-table, .payments-table { width: 50%; margin-inline-start: 50%; border-collapse: collapse; margin-bottom: 12px; color: #000; }
    .tax-table th, .tax-table td, .payments-table th, .payments-table td { padding: 4px 6px; color: #000; }
    .tax-table th, .payments-table th { background: transparent; text-align: start; font-weight: 700; color: #000; }
    .totals-table { width: 100%; border-collapse: collapse; margin-bottom: 12px; color: #000; }
    .totals-table td { padding: 4px 6px; color: #000; }
    .total-row { border-top: 2px solid #000; font-size: 16px; font-weight: 700; color: #000; }
    .footer { text-align: center; margin-top: 16px; padding-top: 10px; border-top: 1px solid #000; color: #000; }
    .powered-by { font-size: 11px; font-weight: 600; margin-top: 8px; color: #000; }
    .text-end { text-align: end !important; }
    .num { unicode-bidi: isolate; white-space: nowrap; }
    .ltr { direction: ltr; unicode-bidi: isolate; }
    .text-muted { color: #000; font-weight: 600; }
    .text-italic { font-style: italic; color: #000; font-weight: 600; }
  `;switch(t){case"thermal58":{let t="extra_large"===r?"17px":"large"===r?"15px":"13px",e="extra_large"===r?700:600;return a+`
        @page { size: 58mm auto; margin: 0; }
        body { color: #000; font-size: ${t}; font-weight: ${e}; width: 58mm; max-width: 58mm; margin: 0 auto; }
        .bill-container { padding: 2mm; width: 100%; max-width: 58mm; font-size: ${t}; font-weight: ${e}; color: #000; }
        .reprint-banner, .online-order-banner { color: #000; border: 2px solid #000; font-size: ${"extra_large"===r?"20px":"large"===r?"18px":"16px"}; font-weight: 700; }
        .header { color: #000; border-bottom: 1px solid #000; }
        .header h1 { font-size: ${"extra_large"===r?"21px":"large"===r?"19px":"17px"}; font-weight: 700; color: #000; }
        .text-muted, .text-italic { color: #000; font-weight: ${e}; }
        .items-table th, .tax-table th, .payments-table th { background: transparent; color: #000; border-bottom: 1px solid #000; font-weight: 700; }
        .items-table td { color: #000; border-bottom: 1px dashed #000; font-size: ${t}; font-weight: ${e}; }
        .total-row { color: #000; border-top: 2px solid #000; font-size: ${"extra_large"===r?"19px":"large"===r?"17px":"15px"}; font-weight: 700; }
        .footer { color: #000; border-top: 1px solid #000; }
        .powered-by { color: #000; font-size: ${"extra_large"===r?"13px":"large"===r?"12px":"11px"}; font-weight: 600; }
        .tax-table, .payments-table { width: 100%; margin-inline-start: 0; }
        .items-table th, .items-table td, .tax-table td, .totals-table td, .payments-table td { padding: 2px 4px; }
        .bill-container { overflow-wrap: anywhere; word-break: break-word; }
        .items-table thead, .items-table tbody { display: block; width: 100%; }
        .items-table thead tr, .items-table tbody tr { display: flex; flex-wrap: wrap; width: 100%; border-bottom: 1px dashed #000; }
        .items-table thead tr { border-bottom: 1px solid #000; }
        .items-table th, .items-table td { border-bottom: none; overflow-wrap: anywhere; word-break: break-word; }
        .items-table th:first-child, .items-table td:first-child { flex: 1 1 100%; width: 100%; max-width: 100%; }
        .items-table th:not(:first-child), .items-table td:not(:first-child) { flex: 1 1 auto; min-width: 0; }
        .items-table td.num { white-space: normal; overflow-wrap: anywhere; word-break: break-word; }
      `}case"thermal80":{let t="extra_large"===r?"18px":"large"===r?"16px":"14px",e="extra_large"===r?700:600;return a+`
        @page { size: 80mm auto; margin: 0; }
        body { color: #000; font-size: ${t}; font-weight: ${e}; width: 80mm; max-width: 80mm; margin: 0 auto; }
        .bill-container { padding: 3mm; width: 100%; max-width: 80mm; font-size: ${t}; font-weight: ${e}; color: #000; }
        .reprint-banner, .online-order-banner { color: #000; border: 2px solid #000; font-size: ${"extra_large"===r?"22px":"large"===r?"20px":"18px"}; font-weight: 700; }
        .header { color: #000; border-bottom: 1px solid #000; }
        .header h1 { font-size: ${"extra_large"===r?"22px":"large"===r?"20px":"18px"}; font-weight: 700; color: #000; }
        .text-muted, .text-italic { color: #000; font-weight: ${e}; }
        .items-table th, .tax-table th, .payments-table th { background: transparent; color: #000; border-bottom: 1px solid #000; font-weight: 700; }
        .items-table td { color: #000; border-bottom: 1px dashed #000; font-size: ${t}; font-weight: ${e}; }
        .total-row { color: #000; border-top: 2px solid #000; font-size: ${"extra_large"===r?"20px":"large"===r?"18px":"16px"}; font-weight: 700; }
        .footer { color: #000; border-top: 1px solid #000; }
        .powered-by { color: #000; font-size: ${"extra_large"===r?"13px":"large"===r?"12px":"11px"}; font-weight: 600; }
        .tax-table, .payments-table { width: 100%; margin-inline-start: 0; }
      `}default:return a}}(y,r.textSize),te=U?.rows??[],tr=(0,a.kW)(G?.chargesBreakdown),ta=new Set(tr.map(t=>t.id)),to=G?.tax!=null||null!=q&&q.lines.length>0,tn=J?.showLargeOrderNumber===!0?(J.orderNumber?.text??"").trim().replace(/^#/,""):"";return`<!DOCTYPE html>
<html lang="${H}" dir="${R}">
<head>
  <meta charset="utf-8">
  <title>${g(X)} ${g(J?.invoiceNumber.text??"")}</title>
  <style>
    ${tt}
    @media print {
      .no-print { display: none !important; }
      body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
  </style>
</head>
<body>
  <div class="bill-container">
    ${Z?.reprintBanner?`<div class="reprint-banner">${g(Z.reprintBanner.primary)}</div>`:""}
    ${Z?.onlineOrderBanner?`<div class="online-order-banner">${g(Z.onlineOrderBanner.label.primary)}${Z.onlineOrderBanner.platform.text?`<div class="online-order-detail">${g(Z.onlineOrderBanner.platform.text)}</div>`:""}${Z.onlineOrderBanner.externalOrderId.text?`<div class="online-order-detail">#${g(Z.onlineOrderBanner.externalOrderId.text)}</div>`:""}</div>`:""}
    \x3c!-- Header --\x3e
    <div class="header">
      ${Y?.logo&&Y.logo.startsWith("data:image/")?`<div class="logo-container"><img class="receipt-logo" src="${g(Y.logo)}" alt="Logo" /></div>`:""}
      ${Y?.name?`<h1>${g(Y.name.text)}</h1>`:""}
      ${Y?.address?`<p>${g(Y.address.text).replace(/\n/g,"<br>")}</p>`:""}
      ${Y?.phone&&Y.phoneLabel?`<p>${g(Y.phoneLabel.primary)}: ${b(Y.phone,R)}</p>`:""}
      ${Y?.taxId?`<p>${g(Y.taxId.label.primary)}: ${b(Y.taxId.value,R)}</p>`:""}
    </div>

    \x3c!-- Bill Details --\x3e
    ${tn?`<div class="order-number-banner" dir="ltr" style="direction: ltr; unicode-bidi: isolate; font-size: 1.5em; font-weight: 800; text-align: center; border: 2px solid #000; padding: 4px 8px; margin: 6px 0;">#${g(tn)}</div>`:""}
    <div class="bill-details">
      <table>
        <tr>
          <td><strong>${g(X)}</strong> ${J?b(J.invoiceNumber,R):""}</td>
          <td class="text-end"><strong>${g(V.date)}</strong> ${J?g(function(t,e,r){if(!t)return"";try{let a=(0,d.AK)(t);if(isNaN(a.getTime()))return t;return(0,n.nN)(a,e.country,e.timezone||Intl.DateTimeFormat().resolvedOptions().timeZone,{digits:e.number_digits,calendar:e.calendar},{year:"numeric",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"},r)}catch{return t}}(J.timestamp.text,e,c.Yj[F]?.locale??F)):""}</td>
        </tr>
        ${J?.table?`<tr><td><strong>${g(V.table)}</strong> ${g(J.table.name.text)}</td><td></td></tr>`:""}
        ${K?.heading?`<tr><td colspan="2"><strong>${g(K.heading.primary)}</strong></td></tr>`:""}
        ${K?.name?`<tr><td><strong>${g(V.customer)}</strong> ${g(K.name.text)}</td><td></td></tr>`:""}
        ${K?.phone?`<tr><td><strong>${g(V.customerNo)}</strong> ${b(K.phone,R)}</td><td></td></tr>`:""}
        ${K?.address?`<tr><td><strong>${g(V.deliveryAddress)}</strong> ${b(K.address,R).replace(/\n/g,"<br>")}</td><td></td></tr>`:""}
      </table>
    </div>

    \x3c!-- Items Table --\x3e
    <table class="items-table">
      <thead>
        <tr>
          <th>${g(U?.header.item.primary??"")}</th>
          <th class="text-end">${g(U?.header.quantity.primary??"")}</th>
          <th class="text-end">${g(V.rate)}</th>
          <th class="text-end">${g(U?.header.amount.primary??"")}</th>
        </tr>
      </thead>
      <tbody>
        ${te.map(t=>{let r;return`
          <tr>
            <td>
              ${g(t.name.text)}
              ${t.addons.length>0?`<br><small class="text-muted">${t.addons.map(t=>`+ ${g(t.name.text)}${(t.quantity??1)>1?` \xd7${g(t.quantity)}`:""}${t.price>0?` (${$(t.price,e,O)})`:""}`).join(", ")}</small>`:""}
              ${t.specialInstructions?`<br><small class="text-italic">${g(t.specialInstructions.text)}</small>`:""}
            </td>
            <td class="text-end num">${r=t.quantity,(0,n.w4)(Number(r)||0,e.country,{digits:e.number_digits})}</td>
            <td class="text-end num">${$(t.unitPrice??0,e,O)}</td>
            <td class="text-end num">${$(t.amount,e,O)}</td>
          </tr>
        `}).join("")}
      </tbody>
    </table>

    \x3c!-- Tax Breakdown --\x3e
    ${q&&q.lines.length>0?`
    <table class="tax-table">
      <thead>
        <tr><th colspan="2">${g(V.taxDetails)}</th></tr>
      </thead>
      <tbody>
        ${q.lines.map(t=>`
          <tr><td>${g(null===t.rate?t.label.primary:`${t.label.primary} @${t.rate}%`)}</td><td class="text-end num">${$(t.amount,e,O)}</td></tr>
        `).join("")}
      </tbody>
    </table>
    `:""}

    \x3c!-- Totals --\x3e
    <table class="totals-table">
      ${G?`
      ${G.pointsRedeemed?`<tr><td>${g(G.pointsRedeemed.label.primary)}</td><td class="text-end num">-${g(G.pointsRedeemed.points)} pts</td></tr>`:""}
      <tr><td>${g(G.subtotal.label.primary)}</td><td class="text-end num">${$(G.subtotal.amount,e,O)}</td></tr>
      ${G.discount?`<tr><td>${g(G.discount.label.primary)}</td><td class="text-end num">-${$(G.discount.amount,e,O)}</td></tr>`:""}
      ${G.tax?`<tr><td>${g(V.totalTax)}</td><td class="text-end num">${$(G.tax.amount,e,O)}</td></tr>`:""}
      ${G.serviceCharge&&!ta.has("service_charge")?`<tr><td>${g(G.serviceCharge.label.primary)}</td><td class="text-end num">${$(G.serviceCharge.amount,e,O)}</td></tr>`:""}
      ${G.deliveryCharge?`<tr><td>${g(V.deliveryCharge)}</td><td class="text-end num">${$(G.deliveryCharge.amount,e,O)}</td></tr>`:""}
      ${G.packagingCharge&&!ta.has("packaging_charge")?`<tr><td>${g(V.packagingCharge)}</td><td class="text-end num">${$(G.packagingCharge.amount,e,O)}</td></tr>`:""}
      ${tr.map(t=>`<tr><td>${g(t.name)}</td><td class="text-end num">${$(t.amount,e,O)}</td></tr>`).join("")}
      <tr class="total-row"><td><strong>${g(V.grandTotal)}</strong></td><td class="text-end num"><strong>${$(G.grandTotal.amount,e,O)}</strong></td></tr>
      ${G.pointsEarned?`<tr><td>${g(G.pointsEarned.label.primary)}</td><td class="text-end num">${g(G.pointsEarned.points)} pts</td></tr>`:""}
      ${G.pointsBalance?`<tr><td>${g(G.pointsBalance.label.primary)}</td><td class="text-end num">${g(G.pointsBalance.points)} pts</td></tr>`:""}
      `:""}
    </table>

    \x3c!-- Payments --\x3e
    ${W&&W.lines.length>0?`
    <table class="payments-table">
      <thead>
        <tr><th colspan="2">${g(V.paymentsHeader)}</th></tr>
      </thead>
      <tbody>
        ${W.lines.map(t=>(0,m.a2)(t).map(t=>{var r;return`
          <tr><td>${g(void 0!==(r=t.label).conceptId?r.primary:r.primary.charAt(0).toUpperCase()+r.primary.slice(1))}</td><td class="text-end num">${$(t.amount,e,O)}</td></tr>
        `}).join("")).join("")}
      </tbody>
    </table>
    `:""}

    \x3c!-- Footer --\x3e
    <div class="footer">
      ${Z?.footerNote?`<p>${g(Z.footerNote.text)}</p>`:`<p>${g(V.thankYou)}</p>`}
      ${to?`<p>${g(V.taxIncluded)}</p>`:""}
      <p class="powered-by">${g(p.PC)}</p>
    </div>
  </div>

  <div class="no-print" style="text-align:center;margin-top:20px;">
    <button onclick="window.print()" style="padding:10px 20px;font-size:16px;cursor:pointer;">${g(V.printBill)}</button>
  </div>
</body>
</html>
  `}function x(t,e,r){return t?.primary??(0,s.wv)(e,r)}function w(t,e,r,a){let o=(0,s.wv)(e,a);return t&&t.primary!==o?t.primary:(0,s.wv)(r,a)}function $(t,e,r=!1){let a=Number.isFinite(Number(t))?Number(t):0,o={currencyDisplay:e.currency_display,digits:e.number_digits},i=(0,n.EJ)(e.currency),l=10**i,d=i>0&&Math.round(a*l)%l!=0,s=("IRR"===e.currency||!e.currency&&"IR"===e.country)&&("toman"===e.currency_display||"toman_short"===e.currency_display);if(r&&!d&&!s){let t=(0,n.jM)(e.country)?.locale??"en-US",r="latin"===e.number_digits?"latn":void 0,i=e.currency;try{return new Intl.NumberFormat(t,{style:"currency",currency:i,currencyDisplay:(0,n.Qn)(i,t)===i?"code":(0,n.RP)(i,t),...r?{numberingSystem:r}:{},minimumFractionDigits:0,maximumFractionDigits:0}).format(a)}catch{return(0,n.wH)(a,e.country,e.currency,o)}}return(0,n.wH)(a,e.country,e.currency,o)}}}]);