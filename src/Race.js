import { CELL, center, direction } from './Circuit.js';

// Avance de un auto. Cada casilla cuenta solo si viene después de la anterior,
// así no vale cruzar la meta marcha atrás.
export class Progress {

	constructor( path, laps ) {

		this.path = path;
		this.laps = laps;
		this.k = 0; // casillas recorridas en orden
		this.lapTimes = [];
		this.finishedAt = null;
		this.distance = 0;

	}

	// Devuelve 'lap' o 'finish' cuando se completa una vuelta.
	step( pos, time ) {

		if ( this.finishedAt !== null ) return null;

		const { path } = this;
		const n = path.length;
		const next = path[ ( this.k + 1 ) % n ];
		if ( Math.floor( pos.x / CELL ) === next[ 0 ] && Math.floor( pos.z / CELL ) === next[ 1 ] ) this.k ++;

		const [ cx, cz ] = center( path[ this.k % n ] );
		const [ dx, dz ] = direction( path, this.k );
		const along = ( pos.x - cx ) * dx + ( pos.z - cz ) * dz;
		this.distance = this.k * CELL + Math.max( - CELL / 2, Math.min( CELL / 2, along ) );

		if ( this.k < n * ( this.lapTimes.length + 1 ) || along < 0 ) return null;

		this.lapTimes.push( time - this.lapTimes.reduce( ( a, b ) => a + b, 0 ) );
		if ( this.lapTimes.length < this.laps ) return 'lap';
		this.finishedAt = time;
		return 'finish';

	}

}

// De primero a último: los que llegaron por tiempo, los demás por distancia.
export function ranking( cars ) {

	return [ ...cars ].sort( ( a, b ) =>
		( a.progress.finishedAt ?? Infinity ) - ( b.progress.finishedAt ?? Infinity ) || b.progress.distance - a.progress.distance );

}
