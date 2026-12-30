// Salas para jugar con amigos. No hay servidor propio: los teléfonos se pasan
// mensajes por dos servidores MQTT públicos y gratuitos (si uno falla, queda el otro).
// Todo va cifrado con una clave que sale del código de la sala, que viaja solo en
// el enlace, así que esos servidores no pueden leer ni falsificar nada.
import mqtt from 'mqtt/dist/mqtt.esm';

const CODE = /^[a-z2-7]{16}$/;
const LOST = 7000; // ms sin noticias para dar a alguien por desconectado
const LETTERS = 'abcdefghijklmnopqrstuvwxyz234567';

export const newCode = () => [ ...crypto.getRandomValues( new Uint8Array( 16 ) ) ].map( ( b ) => LETTERS[ b & 31 ] ).join( '' );
export const codeFromHash = ( hash ) => { const code = hash.replace( /^#sala-/, '' ); return hash.startsWith( '#sala-' ) && CODE.test( code ) ? code : null; };

export class Room {

	// getInfo() devuelve lo propio que ven los demás (nombre, auto, pista…).
	constructor( code, isCreator, getInfo, handlers ) {

		Object.assign( this, { code, getInfo, handlers } );
		this.id = newCode().slice( 0, 10 );
		this.joined = isCreator ? 0 : Date.now();
		this.opened = performance.now();
		this.peers = new Map();
		this.seq = 0;
		this.closed = false;
		this.clients = [];
		this.open();

	}

	async open() {

		const bytes = new TextEncoder().encode( 'mini-carrera:' + this.code );
		const hash = new Uint8Array( await crypto.subtle.digest( 'SHA-512', bytes ) );
		this.key = await crypto.subtle.importKey( 'raw', hash.slice( 0, 32 ), 'AES-GCM', false, [ 'encrypt', 'decrypt' ] );
		this.topic = 'minicarrera/' + [ ...hash.slice( 32, 48 ) ].map( ( b ) => b.toString( 16 ).padStart( 2, '0' ) ).join( '' );
		if ( this.closed ) return;

		this.clients = BROKERS.map( ( url ) => {

			const client = mqtt.connect( url, { protocolVersion: 4, reconnectPeriod: 2000, connectTimeout: 8000, keepalive: 20, clientId: 'mc_' + newCode() } );
			client.on( 'connect', () => client.subscribe( this.topic, () => this.sendInfo() ) );
			client.on( 'message', ( _, data ) => this.receive( data ) );
			client.on( 'close', () => this.handlers.change() );
			client.on( 'error', () => {} ); // reintenta solo
			return client;

		} );
		this.timer = setInterval( () => { this.sendInfo(); this.prune(); }, 1000 );

	}

	get connected() { return this.clients.some( ( c ) => c.connected ); }

	// Al entrar se espera un poco a saber quién hay antes de decidir quién manda.
	get ready() { return this.connected && ( this.joined === 0 || this.peers.size > 0 || performance.now() - this.opened > 4000 ); }

	// Manda quien creó la sala; si se va, quien lleve más tiempo.
	get host() {

		return [ this, ...this.peers.values() ].reduce( ( a, b ) => b.joined < a.joined || ( b.joined === a.joined && b.id < a.id ) ? b : a );

	}

	get isHost() { return this.ready && this.host === this; }

	sendInfo() { this.send( 'info', { joined: this.joined, ...this.getInfo() } ); }

	async send( kind, data ) {

		if ( this.closed || ! this.connected ) return;
		const text = JSON.stringify( { ...data, kind, id: this.id, seq: ++ this.seq, at: Math.round( performance.now() ) } );
		const iv = crypto.getRandomValues( new Uint8Array( 12 ) );
		const body = new Uint8Array( await crypto.subtle.encrypt( { name: 'AES-GCM', iv }, this.key, new TextEncoder().encode( text ) ) );
		const packet = new Uint8Array( 12 + body.length );
		packet.set( iv );
		packet.set( body, 12 );
		if ( this.closed ) return;
		for ( const c of this.clients ) if ( c.connected ) c.publish( this.topic, packet, { qos: 0 } );

	}

	async receive( packet ) {

		let m;

		try {

			const data = new Uint8Array( packet );
			if ( data.length > 8192 ) return;
			m = JSON.parse( new TextDecoder().decode( await crypto.subtle.decrypt( { name: 'AES-GCM', iv: data.slice( 0, 12 ) }, this.key, data.slice( 12 ) ) ) );

		} catch { return; } // no es de esta sala

		if ( this.closed || typeof m?.id !== 'string' || m.id === this.id || ! Number.isFinite( m.seq ) || ! Number.isFinite( m.at ) ) return;

		let peer = this.peers.get( m.id );

		if ( m.kind === 'bye' ) {

			if ( peer ) { this.peers.delete( m.id ); this.handlers.leave( peer ); this.handlers.change(); }
			return;

		}

		if ( ! peer ) {

			// Se entra a la lista con el primer «info», que trae nombre y auto.
			if ( m.kind !== 'info' || ! Number.isFinite( m.joined ) || this.peers.size > 30 ) return;
			peer = { id: m.id, seqs: {}, joined: m.joined };
			this.peers.set( m.id, peer );
			this.sendInfo(); // para que quien llega nos vea al momento

		}

		if ( m.seq <= ( peer.seqs[ m.kind ] ?? 0 ) ) return; // repetido por el otro servidor, o viejo
		peer.seqs[ m.kind ] = m.seq;
		peer.seen = performance.now();
		if ( m.kind === 'info' ) { peer.info = m; this.handlers.info( peer ); this.handlers.change(); }
		if ( m.kind === 'pos' ) this.handlers.pos( peer, m );

	}

	prune() {

		const now = performance.now();
		for ( const peer of this.peers.values() ) if ( now - peer.seen > LOST ) { this.peers.delete( peer.id ); this.handlers.leave( peer ); }
		this.handlers.change();

	}

	close() {

		this.send( 'bye', {} ).finally( () => {

			this.closed = true;
			clearInterval( this.timer );
			for ( const c of this.clients ) c.end();

		} );

	}

}

// Suaviza el movimiento de un auto remoto: lo dibuja un poco en el pasado, entre
// las dos últimas posiciones recibidas.
export class Trail {

	constructor() {

		this.points = [];
		this.offset = Infinity;

	}

	push( at, x, z, angle ) {

		this.offset = Math.min( this.offset + 0.5, performance.now() - at );
		this.points.push( { at, x, z, angle } );
		if ( this.points.length > 30 ) this.points.shift();

	}

	read() {

		const { points } = this;
		if ( ! points.length ) return null;
		const at = performance.now() - this.offset - 180;
		let i = points.length - 1;
		while ( i > 0 && points[ i - 1 ].at > at ) i --;
		const b = points[ i ], a = points[ i - 1 ];
		if ( ! a ) return b;
		const t = Math.max( 0, Math.min( ( at - a.at ) / ( b.at - a.at || 1 ), 1 + 200 / ( b.at - a.at || 200 ) ) ); // si faltan datos sigue recto un instante
		const turn = Math.atan2( Math.sin( b.angle - a.angle ), Math.cos( b.angle - a.angle ) );
		return { x: a.x + ( b.x - a.x ) * t, z: a.z + ( b.z - a.z ) * t, angle: a.angle + turn * Math.min( t, 1 ) };

	}

}
