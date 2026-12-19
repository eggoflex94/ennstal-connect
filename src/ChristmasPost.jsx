import React, { useEffect, useState } from "react";
import "./christmas-post.css";

const localDay = () => new Intl.DateTimeFormat("sv-SE", {timeZone:"Europe/Vienna",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
export default function ChristmasPost(){
  const [day,setDay]=useState(localDay);
  useEffect(()=>{
    const timer=setInterval(()=>setDay(localDay()),60000);
    return ()=>clearInterval(timer);
  },[]);
  if(day<"2026-12-20"||day>"2027-01-06")return null;
  return <article className="ec-christmas-post" aria-labelledby="ec-christmas-title">
    <div className="ec-christmas-hero">
      <img src="/christmas-banner-2026.webp" alt="" width="1800" height="600" fetchPriority="high"/>
      <div className="ec-christmas-hero-copy">
        <span className="ec-christmas-brand"><img src="/icon-orange-star-48.png" width="32" height="32" alt=""/>Ennstal Connect</span>
        <h2 id="ec-christmas-title">Merry<br/>Christmas</h2>
        <span className="ec-christmas-subtitle">Frohe Weihnachten im Ennstal!</span>
      </div>
    </div>
    <div className="ec-christmas-body">
      <p>Liebe Ennstal-Connect-Community,</p>
      <p>ich wünsche euch und euren Liebsten von Herzen ein wunderschönes Weihnachtsfest, entspannte Feiertage, viel Gesundheit und viele besondere Momente miteinander. Danke, dass ihr unsere Community mit Leben füllt und das Ennstal ein Stück näher zusammenbringt.</p>
      <p>Als kleines Dankeschön gibt es heuer für jedes aktive Mitglied ein persönliches Weihnachtsgeschenk von mir: <strong>20 Community-Punkte!</strong> 🎁 Auch neu registrierte Mitglieder erhalten das Geschenk, wenn ihr Konto bis einschließlich 26. Dezember freigeschaltet wird.</p>
      <p className="ec-christmas-signature"><img src="/role-star-red.svg" alt="Betreiber" width="26" height="26"/> Frohe Weihnachten, euer egga ❤️</p>
    </div>
  </article>;
}
