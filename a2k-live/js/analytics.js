'use strict';
// Aggregate page-type statistics on production public pages only.
(() => {
  if (location.protocol !== 'https:' ||
      !['addictedtokaraoke.com','www.addictedtokaraoke.com'].includes(location.hostname)) return;
  const path=location.pathname;
  const routes=[
    [/^\/(?:index\.html)?$/, 'home'],
    [/^\/find\.html$/, 'find'],
    [/^\/(?:venue\.html|venues\/[a-z0-9-]+\/?)$/, 'venue'],
    [/^\/(?:host\.html|hosts(?:\/[a-z0-9-]+)?\/?)$/, 'host']
  ];
  const type=routes.find(([pattern])=>pattern.test(path))?.[1];
  if (!type || window.goatcounter || document.querySelector('script[data-goatcounter]')) return;
  const legacy=new URLSearchParams(location.search).get('page');
  if (['venue','host','member','management'].includes(legacy) &&
      !path.endsWith('/'+legacy+'.html')) return;
  const titles={home:'Home',find:'Find Karaoke',venue:'Venue profiles',host:'Host directory and profiles'};
  window.goatcounter={
    path:'/a2k/'+type,
    title:'A2K 2.0 — '+titles[type],
    referrer:'',
    no_events:true
  };
  const script=document.createElement('script');
  script.async=true;
  script.src='https://gc.zgo.at/count.js';
  script.setAttribute('data-goatcounter','https://addictedtokaraoke.goatcounter.com/count');
  script.referrerPolicy='no-referrer';
  document.head.appendChild(script);
})();
