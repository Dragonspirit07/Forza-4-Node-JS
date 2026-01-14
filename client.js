const ROWS = 6;
const COLS = 7;

const socket = io();

// Stato del gioco
let myPlayerNumber = null;
let currentPlayer = 1;
let board = [];

// Elementi UI
const $ = id => document.getElementById(id);
const screens = {
    menu: $('menuScreen'),
    waiting: $('waitingScreen'),
    game: $('gameScreen'),
    end: $('endScreen')
};

// Inizio
creaGriglia();

// Bottoni
$('findMatchBtn').onclick = () => socket.emit('findMatch');
$('cancelBtn').onclick = abbandonaPartita;
$('leaveBtn').onclick = () => confirm('Vuoi uscire?') && abbandonaPartita();
$('rematchBtn').onclick = () => socket.emit('rematch');
$('menuBtn').onclick = abbandonaPartita;

// Messaggi dal server
socket.on('connected', id => console.log('Connesso! ID:', id));

socket.on('waiting', () => mostraSchermata('waiting'));

socket.on('matchFound', data => {
    myPlayerNumber = data.playerNumber;
    mostraSchermata('game');
    aggiornaInfoGiocatori();
});

socket.on('gameState', data => {
    board = data.board;
    currentPlayer = data.currentPlayer;
    
    aggiornaGriglia();
    aggiornaTurno();
    
    if (data.gameStatus === 'finished') {
        setTimeout(() => {
            mostraFinePartita(data.winner);
            if (data.winningMove && data.winner !== 0) {
                evidenziaVincita(data.winningMove.row, data.winningMove.col, data.winner);
            }
        }, 500);
    }
    
    if (data.rematch) mostraSchermata('game');
});

socket.on('gameEnd', () => {
    alert('Avversario disconnesso');
    mostraSchermata('menu');
});

socket.on('leftGame', () => mostraSchermata('menu'));

socket.on('error', msg => alert(msg));

// Griglia
function creaGriglia() {
    const boardDiv = $('board');
    boardDiv.innerHTML = '';
    
    for (let row = 0; row < ROWS; row++) {
        for (let col = 0; col < COLS; col++) {
            const cell = document.createElement('div');
            cell.className = 'cell';
            cell.dataset.row = row;
            cell.dataset.col = col;
            cell.onclick = () => giocaMossa(col);
            boardDiv.appendChild(cell);
        }
    }
}

function aggiornaGriglia() {
    document.querySelectorAll('.cell').forEach(cell => {
        const row = parseInt(cell.dataset.row);
        const col = parseInt(cell.dataset.col);
        const value = board[row][col];
        
        cell.className = 'cell';
        if (value === 1) cell.classList.add('red');
        if (value === 2) cell.classList.add('yellow');
    });
}

function evidenziaVincita(row, col, player) {
    const directions = [{dr:0,dc:1}, {dr:1,dc:0}, {dr:1,dc:1}, {dr:1,dc:-1}];
    
    for (let dir of directions) {
        let cells = [];
        
        for (let i = -3; i <= 3; i++) {
            let r = row + dir.dr * i;
            let c = col + dir.dc * i;
            
            if (r >= 0 && r < ROWS && c >= 0 && c < COLS && board[r][c] === player) {
                cells.push({r, c});
            } else if (cells.length < 4) {
                cells = [];
            }
            
            if (cells.length >= 4) {
                cells.forEach(pos => {
                    const cell = document.querySelector(`.cell[data-row="${pos.r}"][data-col="${pos.c}"]`);
                    if (cell) cell.classList.add('win');
                });
                return;
            }
        }
    }
}


function giocaMossa(col) {
    if (currentPlayer !== myPlayerNumber) {
        alert('Non è il tuo turno!');
        return;
    }
    
    if (board[0][col] !== 0) {
        alert('Colonna piena!');
        return;
    }
    
    socket.emit('makeMove', {col});
}

function abbandonaPartita() {
    socket.emit('leaveGame');
    mostraSchermata('menu');
}


function mostraSchermata(nome) {
    Object.values(screens).forEach(s => s.classList.remove('active'));
    screens[nome].classList.add('active');
}

function aggiornaInfoGiocatori() {
    const p1 = $('player1');
    const p2 = $('player2');
    
    if (myPlayerNumber === 1) {
        p1.querySelector('span').textContent = 'Tu (Rosso)';
        p2.querySelector('span').textContent = 'Avversario';
    } else {
        p1.querySelector('span').textContent = 'Avversario';
        p2.querySelector('span').textContent = 'Tu (Giallo)';
    }
}

function aggiornaTurno() {
    const p1 = $('player1');
    const p2 = $('player2');
    const turnText = $('currentTurn');
    
    p1.classList.remove('active');
    p2.classList.remove('active');
    
    if (currentPlayer === 1) {
        p1.classList.add('active');
        turnText.textContent = myPlayerNumber === 1 ? 'Il tuo' : 'Avversario';
    } else {
        p2.classList.add('active');
        turnText.textContent = myPlayerNumber === 2 ? 'Il tuo' : 'Avversario';
    }
}

function mostraFinePartita(winner) {
    const resultText = $('resultText');
    
    if (winner === 0) {
        resultText.textContent = 'PAREGGIO!';
    } else if (winner === myPlayerNumber) {
        resultText.textContent = 'HAI VINTO!';
    } else {
        resultText.textContent = 'HAI PERSO!';
    }
    
    mostraSchermata('end');
}