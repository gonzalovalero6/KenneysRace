import { CELL, center, direction, isStraight } from './Circuit.js';

// Todos los bots tienen el mismo motor y la misma física que el jugador. Lo que
// cambia es cómo manejan:
//   cut    cuánto se pegan al interior de la curva
//   wide   cuánto se abren antes y después de ella
//   look   a qué distancia empiezan a mirar la siguiente casilla
//   blend  cuánto adelantan la mirada
//   gain   fuerza del giro
//   drift  cuánto corrigen según hacia dónde se desliza el auto (contravolante)
//   calm   cuánto suavizan el volante
//   delay  reflejos, en segundos
//   sway   imprecisión al apuntar, en unidades de pista
export const BEST = { cut: 1.79, wide: 0.52, look: 1.08, blend: 1.35, gain: 8.35, drift: 0.63, calm: 0 };

export const LEVELS = {
	easy: { cut: 0.6, wide: 0, look: 0.9, blend: 0.7, gain: 1.6, drift: 0, calm: 0, delay: 0.08, sway: 1.3 },
	medium: { cut: 1.2, wide: 0.1, look: 1, blend: 0.95, gain: 3.4, drift: 0.32, calm: 0, delay: 0.03, sway: 0.6 },
	hard: { cut: 1.6, wide: 0.4, look: 1.05, blend: 1.2, gain: 5, drift: 0.45, calm: 0, delay: 0.03, sway: 0.4 },
	expert: { ...BEST, delay: 0, sway: 0 },
};

const wrap = ( a ) => Math.atan2( Math.sin( a ), Math.cos( a ) );
const clamp = ( v, m ) => Math.max( - m, Math.min( m, v ) );

export class Bot {

	constructor( path, level, index ) {

		this.level = LEVELS[ level ] ?? level;
		const { cut, wide } = this.level;
		const lane = ( index - 1 ) * 0.35; // para que no vayan en fila exacta

		this.line = path.map( ( cell, i ) => {

			const [ x, z ] = center( cell );
			const [ dx, dz ] = direction( path, i );
			const [ px, pz ] = direction( path, i - 1 );
			if ( ! isStraight( path, i ) ) return [ x + ( dx - px ) * ( cut + lane * 0.3 ), z + ( dz - pz ) * ( cut + lane * 0.3 ) ];

			// En la recta, hacia el lado de afuera de las curvas vecinas.
			let ox = dz * lane, oz = - dx * lane;
			if ( ! isStraight( path, i + 1 ) ) { const [ nx, nz ] = direction( path, i + 1 ); ox -= nx * wide; oz -= nz * wide; }
			if ( ! isStraight( path, i - 1 ) ) { const [ bx, bz ] = direction( path, i - 2 ); ox += bx * wide; oz += bz * wide; }
			return [ x + clamp( ox, 2.4 ), z + clamp( oz, 2.4 ) ];

		} );

		this.queue = [];
		this.time = Math.random() * 100;
		this.phase = index * 2.1;

	}

	drive( vehicle, progress, dt = 1 / 120 ) {

		const L = this.level, n = this.line.length;
		const a = this.line[ ( progress.k + 1 ) % n ], b = this.line[ ( progress.k + 2 ) % n ];
		const { x, z } = vehicle.spherePos;
		const t = Math.max( 0, 1 - Math.hypot( a[ 0 ] - x, a[ 1 ] - z ) / ( CELL * L.look ) ) * L.blend;

		this.time += dt;
		const sx = L.sway * Math.sin( this.time * 1.7 + this.phase ), sz = L.sway * Math.sin( this.time * 2.3 + this.phase * 2 );
		const wanted = Math.atan2( a[ 0 ] + ( b[ 0 ] - a[ 0 ] ) * t + sx - x, a[ 1 ] + ( b[ 1 ] - a[ 1 ] ) * t + sz - z );

		// Al derrapar, el auto apunta a un lado y se mueve hacia otro: se guía por una mezcla.
		const heading = vehicle.heading(), { x: vx, z: vz } = vehicle.sphereVel;
		const slide = Math.hypot( vx, vz ) > 2 ? clamp( wrap( Math.atan2( vx, vz ) - heading ), 1.2 ) : 0;
		const error = wrap( wanted - heading - slide * L.drift );
		const steer = clamp( - error * L.gain + vehicle.angularSpeed * L.calm, 1 );

		if ( ! L.delay ) return { x: steer, power: 1 };
		this.queue.push( steer );
		return { x: this.queue.length > L.delay / dt ? this.queue.shift() : 0, power: 1 };

	}

}
