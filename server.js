const http = require('http');
const fs = require('fs');
const PORT = 3000;

const ROWS = 6;
const COLS = 7;

let waitingPlayers = [];  
let rooms = new Map();  // Mappa delle stanze di gioco


function requestHandler(request, response) {
    let filePath = request.url === '/' ? './index.html' : '.' + request.url;

    fs.readFile(filePath, function(error, data) {
        if (error) {
            response.writeHead(404);
            response.end('File non trovato');
        } else {
            let contentType = 'text/html';
            if (filePath.endsWith('.css')) contentType = 'text/css';
            if (filePath.endsWith('.js')) contentType = 'text/javascript';
            
            response.writeHead(200, {"Content-Type": contentType});
            response.write(data, "utf8");
            response.end();
        }
    });
}

const server = http.createServer(requestHandler);


let io = require('socket.io')(server);  // Crea server Socket.IO

// Quando un client si connette
io.sockets.on('connection', function(socket) {
    console.log('Cliente connesso:', socket.id);
    


    socket.on('findMatch', function() {
        console.log('Cerco partita per:', socket.id);
        
        // C'è qualcuno in attesa?
        if (waitingPlayers.length > 0) {
            // SÌ! Prende il primo in attesa
            let opponent = waitingPlayers.shift();
            
            // Crea la partita
            let roomId = 'room_' + Date.now();
            rooms.set(roomId, {
                players: [opponent.id, socket.id],
                board: creaGriglia(),
                currentPlayer: 1,
                status: 'playing'
            });
            
            // Mette entrambi nella room
            opponent.join(roomId);
            socket.join(roomId);
            
            // Salva il numero del giocatore
            opponent.playerNumber = 1;
            opponent.roomId = roomId;
            socket.playerNumber = 2;
            socket.roomId = roomId;
            
            console.log('Partita creata:', roomId);
            
            // Avvisa il primo giocatore
            opponent.emit('matchFound', {
                roomId: roomId,
                playerNumber: 1
            });
            
            // Avvisa il secondo giocatore
            socket.emit('matchFound', {
                roomId: roomId,
                playerNumber: 2
            });
            
            // Invia lo stato iniziale a entrambi
            let room = rooms.get(roomId);
            io.to(roomId).emit('gameState', {
                board: room.board,
                currentPlayer: room.currentPlayer,
                gameStatus: room.status
            });
            
        } else {
            // NO! Mette in attesa
            waitingPlayers.push(socket);
            socket.emit('waiting');
            console.log('In attesa:', socket.id);
        }
    });
    

    socket.on('makeMove', function(data) {
        let col = data.col;
        let roomId = socket.roomId;
        
        if (!roomId) return;
        
        let room = rooms.get(roomId);
        if (!room) return;
        
        // È il suo turno?
        if (room.currentPlayer !== socket.playerNumber) {
            socket.emit('error', 'Non è il tuo turno');
            return;
        }
        
        // Trova dove cade il disco
        let row = -1;
        for (let r = ROWS - 1; r >= 0; r--) {
            if (room.board[r][col] === 0) {
                row = r;
                break;
            }
        }
        
        // Colonna piena
        if (row === -1) {
            socket.emit('error', 'Colonna piena');
            return;
        }
        
        // Mette il disco
        room.board[row][col] = socket.playerNumber;
        console.log(`Mossa: Giocatore ${socket.playerNumber}, Colonna ${col}`);
        
        // Eventuale vittoria
        if (controllaVittoria(room.board, row, col, socket.playerNumber)) {
            room.status = 'finished';
            io.to(roomId).emit('gameState', {
                board: room.board,
                currentPlayer: room.currentPlayer,
                gameStatus: room.status,
                winner: socket.playerNumber,
                winningMove: { row: row, col: col }
            });
            console.log('Vince giocatore', socket.playerNumber);
            return;
        }
        
        // Pareggio
        if (grigliaCompleta(room.board)) {
            room.status = 'finished';
            io.to(roomId).emit('gameState', {
                board: room.board,
                currentPlayer: room.currentPlayer,
                gameStatus: room.status,
                winner: 0
            });
            console.log('Pareggio');
            return;
        }
        
        // Cambia turno
        room.currentPlayer = room.currentPlayer === 1 ? 2 : 1;
        
        // Invia aggiornamento
        io.to(roomId).emit('gameState', {
            board: room.board,
            currentPlayer: room.currentPlayer,
            gameStatus: room.status,
            lastMove: { row: row, col: col }
        });
    });
    
    // Rivincita
    socket.on('rematch', function() {
        let roomId = socket.roomId;
        if (!roomId) return;
        
        let room = rooms.get(roomId);
        if (!room) return;
        
        // Reset partita
        room.board = creaGriglia();
        room.currentPlayer = 1;
        room.status = 'playing';
        
        console.log('Rivincita in:', roomId);
        
        // Invia aggiornamento
        io.to(roomId).emit('gameState', {
            board: room.board,
            currentPlayer: room.currentPlayer,
            gameStatus: room.status,
            rematch: true
        });
    });
    
    // Abbandono o disconnessione
    socket.on('leaveGame', QuitDisc); 
    socket.on('disconnect', QuitDisc);

    function QuitDisc(){
        console.log('Cliente disconnesso:', socket.id);
        // Rimuove dalla lista di attesa
        waitingPlayers = waitingPlayers.filter(p => p !== socket);
        
        // Se è in una partita, la chiude
        if (socket.roomId) {
        socket.to(socket.roomId).emit('gameEnd', 'disconnection');
        rooms.delete(socket.roomId);
        console.log('Partita chiusa:', socket.roomId);
    }
        
        socket.emit('leftGame');
    };
});    


// Crea griglia vuota
function creaGriglia() {
    let grid = [];
    for (let r = 0; r < ROWS; r++) {
        grid[r] = [];
        for (let c = 0; c < COLS; c++) {
            grid[r][c] = 0;
        }
    }
    return grid;
}

// Controlla se ha vinto
function controllaVittoria(board, row, col, player) {
    // Orizzontale -
    let count = 1;
    for (let c = col - 1; c >= 0 && board[row][c] === player; c--) count++;
    for (let c = col + 1; c < COLS && board[row][c] === player; c++) count++;
    if (count >= 4) return true;
    
    // Verticale |
    count = 1;
    for (let r = row + 1; r < ROWS && board[r][col] === player; r++) count++;
    if (count >= 4) return true;
    
    // Diagonale \
    count = 1;
    for (let r = row - 1, c = col - 1; r >= 0 && c >= 0 && board[r][c] === player; r--, c--) count++;
    for (let r = row + 1, c = col + 1; r < ROWS && c < COLS && board[r][c] === player; r++, c++) count++;
    if (count >= 4) return true;
    
    // Diagonale /
    count = 1;
    for (let r = row - 1, c = col + 1; r >= 0 && c < COLS && board[r][c] === player; r--, c++) count++;
    for (let r = row + 1, c = col - 1; r < ROWS && c >= 0 && board[r][c] === player; r++, c--) count++;
    if (count >= 4) return true;
    
    return false;
}

// Controlla se griglia è piena
function grigliaCompleta(board) {
    for (let c = 0; c < COLS; c++) {
        if (board[0][c] === 0) return false;
    }
    return true;
}

server.listen(PORT, '0.0.0.0', function() {
    const os = require('os');
    const interfaces = os.networkInterfaces();
    let localIP = 'localhost';
    
    // Trova l'IP locale
    for (let name of Object.keys(interfaces)) {
        for (let iface of interfaces[name]) {
            if (iface.family === 'IPv4' && !iface.internal) {
                localIP = iface.address;
                break;
            }
        }
    }
    
    console.log(`
Stesso computer: http://localhost:${PORT} 
Altri dispositivi: http://${localIP}:${PORT}
    `);
});
