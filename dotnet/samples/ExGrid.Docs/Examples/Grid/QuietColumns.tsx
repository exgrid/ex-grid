import { useState, type ReactElement } from 'react';
import { ExGrid } from '@ex-grid/react';
import { full, quiet, source } from './DeskCovers';

export default function QuietColumns(): ReactElement {
    const [hidden, setHidden] = useState(true);
    return (
        <>
            <div className="bar">
                <label>
                    <input type="checkbox" checked={hidden} onChange={event => { setHidden(event.target.checked); }} />
                    {' '}Leave the menu out of the five days
                </label>
            </div>
            <ExGrid source={source} columns={hidden ? quiet : full} viewportHeight={248} viewportWidth="stretch" />
        </>
    );
}
