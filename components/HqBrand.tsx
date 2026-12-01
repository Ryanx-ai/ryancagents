'use client';
import mark from '../public/assets/tethr-mark-white.png';
import styles from './HqBrand.module.css';

export default function HqBrand({onClick}:{onClick:()=>void}){
 return <button type="button" className={styles.brand} onClick={onClick} aria-label="tethr agents | Ryan's HQ, office home" title="Office home">
  <img src={mark.src} width={32} height={32} alt="" aria-hidden="true" className={styles.mark}/>
  <span className={styles.copy}><strong>tethr <span>agents</span></strong><span className={styles.separator} aria-hidden="true">|</span><span className={styles.office}>Ryan’s HQ</span></span>
 </button>;
}
