import ReactTooltip from 'react-tooltip';
import styles from '../styles';

const healthPoints = 25;

const healthLevel = (points) => (points >= 12 ? 'bg-[#d6d3ce]' : points >= 6 ? 'bg-[#f2a03d]' : 'bg-ember');
const marginIndexing = (index) => (index !== healthPoints - 1 ? 'mr-1' : 'mr-0');

const PlayerInfo = ({ player, playerIcon, mt }) => {
  const health = Math.max(0, Number(player?.health) || 0);
  return (
  <div className={`${styles.flexCenter} ${mt ? 'mt-4' : 'mb-4'}`}>
    <img data-for={`Player-${mt ? '1' : '2'}`} data-tip src={playerIcon} alt="player02" className="w-14 h-14 object-cover border-[3px] border-ink grayscale" />

    <div
      data-for={`Health-${mt ? '1' : '2'}`}
      data-tip={`Health: ${health}`}
      className={styles.playerHealth}
    >
      {[...Array(health).keys()].map((item, index) => (
        <div
          key={`player-item-${item}`}
          className={`${styles.playerHealthBar} ${
            index >= healthPoints ? 'bg-[#e8c547]' : healthLevel(health)
          } ${marginIndexing(index)}`}
        />
      ))}
    </div>

    <div
      data-for={`Mana-${mt ? '1' : '2'}`}
      data-tip="Mana"
      className={`${styles.flexCenter} ${styles.playerMana}`}
    >
      {player?.mana || 0}
    </div>

    <ReactTooltip id={`Player-${mt ? '1' : '2'}`} effect="solid" backgroundColor="#111114">
      <p className={styles.playerInfo}>
        <span className={styles.playerInfoSpan}>Name:</span> {player?.playerName}
      </p>
      <p className={styles.playerInfo}>
        <span className={styles.playerInfoSpan}>Address:</span> {player?.playerAddress?.slice(0, 10)}
      </p>
    </ReactTooltip>
    <ReactTooltip id={`Health-${mt ? '1' : '2'}`} effect="solid" backgroundColor="#111114" />
    <ReactTooltip id={`Mana-${mt ? '1' : '2'}`} effect="solid" backgroundColor="#111114" />
  </div>
  );
};

export default PlayerInfo;
