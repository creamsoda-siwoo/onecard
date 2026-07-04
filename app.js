// --- WEB AUDIO ENGINE ---
const AudioEngine = {
  ctx: null,
  enabled: true,

  init() {
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
  },

  playTone(freq, type, duration, delay = 0) {
    if (!this.enabled || !this.ctx) return;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    
    setTimeout(() => {
      try {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        
        osc.type = type;
        osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
        
        gain.gain.setValueAtTime(0.15, this.ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);
        
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        
        osc.start();
        osc.stop(this.ctx.currentTime + duration);
      } catch (e) {
        console.warn('Audio playback failed:', e);
      }
    }, delay * 1000);
  },

  playShuffle() {
    for (let i = 0; i < 5; i++) {
      this.playTone(300 + Math.random() * 200, 'triangle', 0.08, i * 0.08);
    }
  },

  playPlayCard() {
    this.playTone(600, 'sine', 0.12);
    this.playTone(800, 'sine', 0.15, 0.05);
  },

  playDrawCard() {
    this.playTone(350, 'triangle', 0.15);
    this.playTone(280, 'triangle', 0.15, 0.08);
  },

  playAttack() {
    this.playTone(180, 'sawtooth', 0.3);
    this.playTone(150, 'sawtooth', 0.4, 0.15);
  },

  playSuccess() {
    this.playTone(523.25, 'sine', 0.15); // C5
    this.playTone(659.25, 'sine', 0.15, 0.1); // E5
    this.playTone(783.99, 'sine', 0.15, 0.2); // G5
    this.playTone(1046.50, 'sine', 0.35, 0.3); // C6
  },

  playFailure() {
    this.playTone(220, 'sawtooth', 0.25);
    this.playTone(165, 'sawtooth', 0.35, 0.25);
  },

  playAlarm() {
    this.playTone(880, 'sine', 0.1);
    this.playTone(880, 'sine', 0.1, 0.15);
  }
};

// --- GAME LOGIC ---
const SUITS = ['♠', '♥', '♣', '♦'];
const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

class Card {
  constructor(suit, rank, isJoker = false, jokerType = '') {
    this.suit = suit; // ♠, ♥, ♣, ♦, Joker
    this.rank = rank; // 2-A, Black, Color
    this.isJoker = isJoker;
    this.jokerType = jokerType; // black, color
    
    this.attackPower = 0;
    this.attackCards = 0;
    
    if (this.isJoker) {
      if (this.jokerType === 'color') {
        this.attackPower = 5;
        this.attackCards = 7;
      } else {
        this.attackPower = 4;
        this.attackCards = 5;
      }
    } else if (rank === 'A') {
      if (suit === '♠') {
        this.attackPower = 3;
        this.attackCards = 5;
      } else {
        this.attackPower = 2;
        this.attackCards = 3;
      }
    } else if (rank === '2') {
      this.attackPower = 1;
      this.attackCards = 2;
    }
  }

  isRed() {
    return this.suit === '♥' || this.suit === '♦' || (this.isJoker && this.jokerType === 'color');
  }
}

const Game = {
  playerCount: 2,
  players: [], // { id, name, hand, isAI, slot }
  activePlayerIndex: 0,
  direction: 1, // 1: Clockwise, -1: Counter-clockwise
  
  deck: [],
  discardPile: [],
  attackStack: 0,
  activeAttackPower: 0,
  activeSuit: '',
  
  oneCardChecked: false,
  oneCardTimeout: null,
  
  startTime: null,
  isGameOver: false,
  soundInitialized: false,
  kCardRunState: false,
  
  init(playerCount) {
    this.playerCount = playerCount;
    this.resetState();
    this.setupPlayers();
    this.createDeck();
    this.shuffleDeck();
    this.dealCards();
    this.flipFirstCard();
    this.startTime = Date.now();
    this.isGameOver = false;
    this.kCardRunState = false;
    
    this.updateUI();
    this.checkOneCardStatus();
    
    if (this.getCurrentPlayer().isAI) {
      setTimeout(() => this.aiPlay(), 1200);
    }
  },

  resetState() {
    this.deck = [];
    this.discardPile = [];
    this.players = [];
    this.activePlayerIndex = 0;
    this.direction = 1;
    this.attackStack = 0;
    this.activeAttackPower = 0;
    this.activeSuit = '';
    this.oneCardChecked = false;
    if (this.oneCardTimeout) {
      clearTimeout(this.oneCardTimeout);
      this.oneCardTimeout = null;
    }
  },

  setupPlayers() {
    // 0 index is always Human User (Bottom slot)
    this.players.push({
      id: 'user',
      name: '나 (플레이어)',
      hand: [],
      isAI: false,
      slot: 'bottom'
    });

    if (this.playerCount === 2) {
      this.players.push({ id: 'comp1', name: 'AI 컴퓨터 1', hand: [], isAI: true, slot: 'top' });
    } else if (this.playerCount === 3) {
      this.players.push({ id: 'comp1', name: 'AI 컴퓨터 1', hand: [], isAI: true, slot: 'left' });
      this.players.push({ id: 'comp2', name: 'AI 컴퓨터 2', hand: [], isAI: true, slot: 'right' });
    } else if (this.playerCount === 4) {
      this.players.push({ id: 'comp1', name: 'AI 컴퓨터 1', hand: [], isAI: true, slot: 'left' });
      this.players.push({ id: 'comp2', name: 'AI 컴퓨터 2', hand: [], isAI: true, slot: 'top' });
      this.players.push({ id: 'comp3', name: 'AI 컴퓨터 3', hand: [], isAI: true, slot: 'right' });
    }

    // Randomize initial active player
    this.activePlayerIndex = Math.floor(Math.random() * this.playerCount);
  },

  createDeck() {
    for (const suit of SUITS) {
      for (const rank of RANKS) {
        this.deck.push(new Card(suit, rank));
      }
    }
    this.deck.push(new Card('Joker', 'Black', true, 'black'));
    this.deck.push(new Card('Joker', 'Color', true, 'color'));
  },

  shuffleDeck() {
    for (let i = this.deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [this.deck[i], this.deck[j]] = [this.deck[j], this.deck[i]];
    }
    AudioEngine.playShuffle();
  },

  dealCards() {
    for (let i = 0; i < 7; i++) {
      this.players.forEach(p => {
        p.hand.push(this.deck.pop());
      });
    }
  },

  flipFirstCard() {
    let firstCard = this.deck.pop();
    while (firstCard.isJoker || ['A', '2', '7', 'J', 'Q', 'K'].includes(firstCard.rank)) {
      this.deck.unshift(firstCard);
      firstCard = this.deck.pop();
    }
    this.discardPile.push(firstCard);
    this.activeSuit = firstCard.suit;
  },

  getCurrentPlayer() {
    return this.players[this.activePlayerIndex];
  },

  getNextPlayerIndex() {
    return (this.activePlayerIndex + this.direction + this.playerCount) % this.playerCount;
  },

  isValidPlay(card) {
    const topCard = this.discardPile[this.discardPile.length - 1];

    if (this.attackStack > 0) {
      if (card.attackPower > 0 && card.attackPower >= this.activeAttackPower) {
        return true;
      }
      return false;
    }

    if (card.isJoker) return true;
    if (card.suit === this.activeSuit) return true;
    if (!topCard.isJoker && card.rank === topCard.rank) return true;
    
    return false;
  },

  playCard(card, playerIdx) {
    if (this.isGameOver) return;

    const player = this.players[playerIdx];
    const hand = player.hand;
    const idx = hand.indexOf(card);
    if (idx > -1) {
      hand.splice(idx, 1);
    }

    this.discardPile.push(card);
    this.activeSuit = card.isJoker ? this.activeSuit : card.suit;
    
    AudioEngine.playPlayCard();

    // Attack Card Check
    if (card.attackPower > 0) {
      this.attackStack += card.attackCards;
      this.activeAttackPower = card.attackPower;
      AudioEngine.playAttack();
    }

    // One Card alarm resets
    if (!player.isAI) {
      this.oneCardChecked = false;
      this.checkOneCardStatus();
    } else {
      if (player.hand.length === 1) {
        this.showToast(`🤖 ${player.name}: "원카드!"`);
        AudioEngine.playAlarm();
      }
    }

    // Check Win/Burst
    if (hand.length === 0) {
      this.endGame(player.id === 'user' ? 'user' : 'computer', player.name);
      return;
    }

    if (hand.length >= 16) {
      this.showToast(`${player.name}의 카드 수 16장 도달로 파산!`);
      // Remove burst player from game or trigger Game Over
      this.endGame(player.id === 'user' ? 'computer' : 'user', player.name + ' 파산');
      return;
    }

    // K Action
    if (card.rank === 'K') {
      const hasAnotherPlay = hand.some(c => this.isValidPlay(c));
      if (hasAnotherPlay) {
        this.kCardRunState = true;
        this.updateUI();
        if (player.isAI) {
          setTimeout(() => this.aiPlay(), 1000);
        } else {
          this.showToast('K 효과! 한 장 더 제출하세요.');
        }
        return;
      } else {
        this.kCardRunState = false;
        this.showToast(`${player.name}의 K 연계 카드 없어 드로우!`);
        this.drawCard(playerIdx, true);
        return;
      }
    }

    this.kCardRunState = false;

    // 7 Action
    if (card.rank === '7') {
      if (!player.isAI) {
        this.openSuitModal();
      } else {
        // AI suit choosing logic
        const suitsCount = {};
        SUITS.forEach(s => suitsCount[s] = 0);
        player.hand.forEach(c => {
          if (c.suit !== 'Joker') suitsCount[c.suit]++;
        });
        let bestSuit = SUITS[Math.floor(Math.random() * SUITS.length)];
        let maxCount = -1;
        for (const s in suitsCount) {
          if (suitsCount[s] > maxCount) {
            maxCount = suitsCount[s];
            bestSuit = s;
          }
        }
        this.activeSuit = bestSuit;
        this.showToast(`🤖 ${player.name}가 무늬를 [ ${bestSuit} ] 로 변경했습니다.`);
        this.passTurn();
      }
      return;
    }

    // J Action (Jump / Skip next player)
    if (card.rank === 'J') {
      const skippedIdx = this.getNextPlayerIndex();
      this.showToast(`${this.players[skippedIdx].name} 건너뛰기!`);
      // Advance twice
      this.activePlayerIndex = (this.activePlayerIndex + (this.direction * 2) + this.playerCount) % this.playerCount;
      this.updateUI();
      if (this.getCurrentPlayer().isAI) {
        setTimeout(() => this.aiPlay(), 1200);
      }
      return;
    }

    // Q Action (Reverse direction)
    if (card.rank === 'Q') {
      this.direction = -this.direction;
      this.showToast(`진행 방향 전환! (${this.direction === 1 ? '시계 방향' : '반시계 방향'})`);
      this.passTurn();
      return;
    }

    this.passTurn();
  },

  drawCard(playerIdx, autoPass = false) {
    if (this.isGameOver) return;

    if (this.deck.length === 0) {
      if (this.discardPile.length <= 1) {
        this.showToast('더 이상 드로우할 카드가 없습니다!');
        return;
      }
      const topCard = this.discardPile.pop();
      this.deck = [...this.discardPile];
      this.discardPile = [topCard];
      this.shuffleDeck();
    }

    const player = this.players[playerIdx];
    const hand = player.hand;
    
    let drawCount = 1;
    let isAttacked = false;
    if (this.attackStack > 0) {
      drawCount = this.attackStack;
      this.attackStack = 0;
      this.activeAttackPower = 0;
      isAttacked = true;
      this.showToast(`${player.name}가 공격을 받아 ${drawCount}장을 받습니다!`);
    }

    for (let i = 0; i < drawCount; i++) {
      if (this.deck.length > 0) {
        hand.push(this.deck.pop());
      }
    }

    AudioEngine.playDrawCard();

    if (hand.length >= 16) {
      this.endGame(player.id === 'user' ? 'computer' : 'user', player.name + ' 파산');
      return;
    }

    this.kCardRunState = false;

    if (isAttacked || autoPass) {
      this.passTurn();
    } else {
      const drawnCard = hand[hand.length - 1];
      if (!player.isAI) {
        if (this.isValidPlay(drawnCard)) {
          this.showToast('뽑은 카드를 내거나 턴을 넘기세요.');
          this.updateUI();
        } else {
          this.passTurn();
        }
      } else {
        if (this.isValidPlay(drawnCard)) {
          setTimeout(() => this.playCard(drawnCard, playerIdx), 800);
        } else {
          this.passTurn();
        }
      }
    }
  },

  passTurn() {
    if (this.isGameOver) return;
    this.activePlayerIndex = this.getNextPlayerIndex();
    this.updateUI();

    if (this.getCurrentPlayer().isAI) {
      setTimeout(() => this.aiPlay(), 1200);
    }
  },

  aiPlay() {
    if (!this.getCurrentPlayer().isAI || this.isGameOver) return;

    const activePlayer = this.getCurrentPlayer();
    const activeIdx = this.activePlayerIndex;

    // AI checks if User has 1 card left and catches User if un-declared
    const userPlayer = this.players.find(p => p.id === 'user');
    if (userPlayer && userPlayer.hand.length === 1 && !this.oneCardChecked) {
      this.oneCardChecked = true;
      if (this.oneCardTimeout) clearTimeout(this.oneCardTimeout);
      
      this.showToast(`🤖 ${activePlayer.name}: "플레이어 검거! 원카드 미선언!"`);
      AudioEngine.playTone(200, 'sawtooth', 0.5);
      
      for (let i = 0; i < 2; i++) {
        if (this.deck.length > 0) userPlayer.hand.push(this.deck.pop());
      }
      
      if (userPlayer.hand.length >= 16) {
        this.endGame('computer', '플레이어 파산');
        return;
      }
      this.updateUI();
    }

    const playableCards = activePlayer.hand.filter(card => this.isValidPlay(card));

    if (playableCards.length === 0) {
      this.drawCard(activeIdx);
      return;
    }

    // AI Select Card
    let cardToPlay = null;

    if (this.attackStack > 0) {
      playableCards.sort((a, b) => a.attackPower - b.attackPower);
      cardToPlay = playableCards[0];
    } else {
      const attackCards = playableCards.filter(c => c.attackPower > 0);
      const nextP = this.players[this.getNextPlayerIndex()];
      if (attackCards.length > 0 && nextP.hand.length < 4) {
        cardToPlay = attackCards[Math.floor(Math.random() * attackCards.length)];
      } else {
        const standardCards = playableCards.filter(c => !c.isJoker && !['A', '2', 'J', 'Q', 'K', '7'].includes(c.rank));
        if (standardCards.length > 0) {
          cardToPlay = standardCards[Math.floor(Math.random() * standardCards.length)];
        } else {
          cardToPlay = playableCards[Math.floor(Math.random() * playableCards.length)];
        }
      }
    }

    if (cardToPlay) {
      this.playCard(cardToPlay, activeIdx);
    }
  },

  checkOneCardStatus() {
    const btn = document.getElementById('btn-onecard');
    const userPlayer = this.players.find(p => p.id === 'user');
    if (!userPlayer) return;

    if (userPlayer.hand.length === 1 && !this.oneCardChecked) {
      btn.classList.remove('hidden');
      this.oneCardTimeout = setTimeout(() => {
        btn.classList.add('hidden');
      }, 2000);
    } else {
      btn.classList.add('hidden');
    }
  },

  declareOneCard() {
    this.oneCardChecked = true;
    AudioEngine.playSuccess();
    this.showToast('👤 나: "원카드!" 안전하게 선언했습니다.');
    document.getElementById('btn-onecard').classList.add('hidden');
    if (this.oneCardTimeout) {
      clearTimeout(this.oneCardTimeout);
      this.oneCardTimeout = null;
    }
  },

  openSuitModal() {
    document.getElementById('suit-modal').classList.remove('hidden');
  },

  selectSuit(suit) {
    this.activeSuit = suit;
    document.getElementById('suit-modal').classList.add('hidden');
    this.showToast(`지정 무늬를 [ ${suit} ] 로 변경했습니다.`);
    this.passTurn();
  },

  endGame(result, winnerName) {
    this.isGameOver = true;
    const modal = document.getElementById('gameover-modal');
    const title = document.getElementById('gameover-title');
    const msg = document.getElementById('gameover-message');
    const emoji = document.getElementById('gameover-emoji');
    const summaryTime = document.getElementById('summary-time');
    const summaryCards = document.getElementById('summary-cards');

    const elapsedMs = Date.now() - this.startTime;
    const min = String(Math.floor(elapsedMs / 60000)).padStart(2, '0');
    const sec = String(Math.floor((elapsedMs % 60000) / 1000)).padStart(2, '0');
    summaryTime.textContent = `${min}:${sec}`;

    const user = this.players.find(p => p.id === 'user');
    summaryCards.textContent = `${user.hand.length}장`;

    if (result === 'user') {
      title.textContent = '승리하였습니다!';
      emoji.textContent = '🏆';
      msg.textContent = `축하합니다! 게임에서 완벽한 승리를 거두었습니다.`;
      AudioEngine.playSuccess();
    } else {
      title.textContent = '패배하였습니다!';
      emoji.textContent = '💀';
      msg.textContent = `${winnerName} 플레이어가 선두로 완승 혹은 파산시켰습니다.`;
      AudioEngine.playFailure();
    }

    modal.classList.remove('hidden');
  },

  showToast(message) {
    const toast = document.getElementById('turn-toast');
    toast.textContent = message;
    toast.classList.remove('hidden');
    if (this.toastTimeout) clearTimeout(this.toastTimeout);
    this.toastTimeout = setTimeout(() => {
      toast.classList.add('hidden');
    }, 2500);
  },

  // Dynamic layout rendering in flat/linear form
  updateUI() {
    // Deck size
    document.getElementById('deck-count').textContent = this.deck.length;

    // Direction display
    const dirInd = document.getElementById('direction-indicator');
    dirInd.textContent = this.direction === 1 ? '순방향 ➡️' : '역방향 ⬅️';

    // Update attack indicator
    const attackIndicator = document.getElementById('attack-indicator');
    if (this.attackStack > 0) {
      attackIndicator.classList.remove('hidden');
      document.getElementById('attack-count').textContent = this.attackStack;
    } else {
      attackIndicator.classList.add('hidden');
    }

    // Active suit display
    const activeSuitDisplay = document.getElementById('active-suit-display');
    const activeSuitIcon = document.getElementById('active-suit-icon');
    if (this.discardPile.length > 0) {
      activeSuitDisplay.classList.remove('hidden');
      activeSuitIcon.textContent = this.activeSuit;
      activeSuitDisplay.style.color = (this.activeSuit === '♥' || this.activeSuit === '♦') ? 'var(--suit-red)' : '#fff';
    }

    // Hide/show slot slots based on player counts
    const slots = ['left', 'top', 'right'];
    slots.forEach(s => {
      const el = document.getElementById(`slot-${s}`);
      if (el) el.classList.add('hidden');
    });

    this.players.forEach((p, idx) => {
      const isCurrent = idx === this.activePlayerIndex;
      
      // Update badge
      const badge = document.getElementById(`badge-${p.slot}`);
      if (badge) {
        const dot = badge.querySelector('.badge-dot');
        const countBadge = badge.querySelector('.player-card-count-badge');
        
        dot.className = isCurrent ? 'badge-dot status-active' : 'badge-dot status-idle';
        if (isCurrent) {
          badge.classList.add('active-turn-glow');
        } else {
          badge.classList.remove('active-turn-glow');
        }
        countBadge.textContent = `(${p.hand.length})`;
      }

      // Show parent slot
      const slotEl = document.getElementById(`slot-${p.slot}`);
      if (slotEl) slotEl.classList.remove('hidden');

      // Render cards linear straight row or column
      const container = document.getElementById(`cards-${p.slot}`);
      if (container) {
        container.innerHTML = '';
        const total = p.hand.length;
        const isHorizontal = p.slot === 'bottom' || p.slot === 'top';

        // Overlapping spacing
        let overlap = 20; // Default spacing for computer card backs
        if (p.id === 'user') {
          overlap = Math.min(32, 450 / Math.max(1, total));
        } else {
          overlap = Math.min(18, 250 / Math.max(1, total));
        }

        p.hand.forEach((card, cardIdx) => {
          let cardEl;
          if (p.isAI) {
            // Draw card backs
            cardEl = document.createElement('div');
            cardEl.className = 'card card-back';
          } else {
            cardEl = this.createCardElement(card);
            const playable = isCurrent && this.isValidPlay(card);
            if (!playable) {
              cardEl.classList.add('unplayable');
            } else {
              cardEl.addEventListener('click', () => {
                this.playCard(card, idx);
              });
            }
          }

          // Arrange in flat, straight lines (no rotations)
          if (isHorizontal) {
            cardEl.style.left = `${cardIdx * overlap}px`;
            cardEl.style.top = '0px';
          } else {
            // Vertical placement
            cardEl.style.top = `${cardIdx * overlap}px`;
            cardEl.style.left = '0px';
          }

          container.appendChild(cardEl);
        });

        // Set dimensions of the hand slots
        if (isHorizontal) {
          container.style.width = total > 0 ? `${(total - 1) * overlap + 80}px` : '80px';
        } else {
          container.style.height = total > 0 ? `${(total - 1) * overlap + 120}px` : '120px';
        }
      }
    });

    // Top discard card
    const discardContainer = document.getElementById('discard-pile');
    discardContainer.innerHTML = '';
    if (this.discardPile.length > 0) {
      const topDiscard = this.discardPile[this.discardPile.length - 1];
      const discardEl = this.createCardElement(topDiscard);
      discardEl.style.transform = 'rotate(-5deg)';
      discardContainer.appendChild(discardEl);
    }
  },

  createCardElement(card) {
    const cardEl = document.createElement('div');
    const isRed = card.isRed();
    cardEl.className = `card ${isRed ? 'red' : 'black'}`;
    
    if (card.attackPower > 0) {
      cardEl.classList.add('attack-card');
    }

    if (card.isJoker) {
      cardEl.classList.add('joker-card', card.jokerType);
      cardEl.innerHTML = `
        <div class="card-top">
          <div class="card-value">JOKER</div>
        </div>
        <div class="card-center">🤡</div>
        <div class="card-bottom">
          <div class="card-value">JOKER</div>
        </div>
      `;
    } else {
      cardEl.innerHTML = `
        <div class="card-top">
          <div class="card-value">${card.rank}</div>
          <div class="card-suit">${card.suit}</div>
        </div>
        <div class="card-center">${card.suit}</div>
        <div class="card-bottom">
          <div class="card-value">${card.rank}</div>
          <div class="card-suit">${card.suit}</div>
        </div>
      `;
    }

    return cardEl;
  }
};

// --- INITIALIZATION & EVENTS ---
document.addEventListener('DOMContentLoaded', () => {
  // Lobby Handlers
  const lobbyModal = document.getElementById('lobby-modal');
  const lobbyBtns = document.querySelectorAll('.lobby-btn');
  let selectedPlayersCount = 2;

  lobbyBtns.forEach(btn => {
    btn.addEventListener('click', (e) => {
      lobbyBtns.forEach(b => b.classList.remove('active'));
      e.target.classList.add('active');
      selectedPlayersCount = parseInt(e.target.getAttribute('data-players'));
    });
  });

  document.getElementById('btn-start-game').addEventListener('click', () => {
    lobbyModal.classList.add('hidden');
    if (!Game.soundInitialized) {
      AudioEngine.init();
      Game.soundInitialized = true;
    }
    Game.init(selectedPlayersCount);
  });

  // Sound Toggle
  const btnSound = document.getElementById('btn-sound');
  btnSound.addEventListener('click', () => {
    if (!Game.soundInitialized) {
      AudioEngine.init();
      Game.soundInitialized = true;
    }
    AudioEngine.enabled = !AudioEngine.enabled;
    btnSound.textContent = AudioEngine.enabled ? '🔊' : '🔇';
  });

  // Deck click
  document.getElementById('card-deck').addEventListener('click', () => {
    const curP = Game.getCurrentPlayer();
    if (curP && !curP.isAI) {
      Game.drawCard(Game.activePlayerIndex);
    }
  });

  // One Card Yell
  document.getElementById('btn-onecard').addEventListener('click', () => {
    Game.declareOneCard();
  });

  // Help & Restarts
  document.getElementById('btn-rules').addEventListener('click', () => {
    document.getElementById('rules-modal').classList.remove('hidden');
  });
  document.getElementById('btn-close-rules').addEventListener('click', () => {
    document.getElementById('rules-modal').classList.add('hidden');
  });

  document.getElementById('btn-restart').addEventListener('click', () => {
    lobbyModal.classList.remove('hidden');
  });
  document.getElementById('btn-play-again').addEventListener('click', () => {
    document.getElementById('gameover-modal').classList.add('hidden');
    lobbyModal.classList.remove('hidden');
  });

  // Suit selections
  const suitBtns = document.querySelectorAll('.suit-btn');
  suitBtns.forEach(btn => {
    btn.addEventListener('click', (e) => {
      const suit = e.target.getAttribute('data-suit');
      Game.selectSuit(suit);
    });
  });
});
