// Se maneja solo con izquierda y derecha: apoyas el dedo en cualquier parte y lo
// deslizas. En computadora, las flechas o A y D.
const RANGE = 48;

export class Controls {

	constructor( zone, base, knob ) {

		this.keys = {};
		this.pointer = null;
		this.x = 0;
		this.base = base;
		this.knob = knob;

		window.addEventListener( 'keydown', ( e ) => { this.keys[ e.code ] = true; } );
		window.addEventListener( 'keyup', ( e ) => { this.keys[ e.code ] = false; } );
		window.addEventListener( 'blur', () => this.release() );

		zone.addEventListener( 'pointerdown', ( e ) => {

			if ( this.pointer !== null ) return;
			zone.setPointerCapture( e.pointerId );
			this.pointer = e.pointerId;
			this.origin = e.clientX;
			base.style.top = e.clientY + 'px';
			base.hidden = false;
			this.move( e.clientX );

		} );

		zone.addEventListener( 'pointermove', ( e ) => { if ( e.pointerId === this.pointer ) this.move( e.clientX ); } );

		const end = ( e ) => { if ( e.pointerId === this.pointer ) this.release(); };
		zone.addEventListener( 'pointerup', end );
		zone.addEventListener( 'pointercancel', end );

	}

	move( clientX ) {

		// El centro sigue al dedo cuando se pasa del tope: cambiar de lado responde al instante.
		this.origin = Math.min( clientX + RANGE, Math.max( clientX - RANGE, this.origin ) );
		this.x = ( clientX - this.origin ) / RANGE;
		this.base.style.left = this.origin + 'px';
		this.knob.style.transform = `translateX(${ this.x * RANGE }px)`;

	}

	release() {

		this.pointer = null;
		this.keys = {};
		this.x = 0;
		this.knob.style.transform = '';
		this.base.hidden = true;

	}

	// -1 izquierda, 1 derecha
	read() {

		if ( this.pointer !== null ) return Math.abs( this.x ) < 0.08 ? 0 : this.x;
		const k = this.keys;
		return ( k.KeyD || k.ArrowRight ? 1 : 0 ) - ( k.KeyA || k.ArrowLeft ? 1 : 0 );

	}

}
