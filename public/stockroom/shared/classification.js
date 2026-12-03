/* One policy shared by the browser and Node.js. Classification only, not physical safety or capacity. */
(function(root, factory) {
    const policy = factory();
    if (typeof module === 'object' && module.exports)
        module.exports = policy;
    else
        root.StockroomClassification = policy;
})(typeof globalThis !== 'undefined' ? globalThis : this, function() {
    const TYPES = Object.freeze(['Normal', 'Fragile', 'Flammable', 'Explosive', 'High value', 'Expired']);
    const ZONE_TYPES = Object.freeze(['General', 'Mixed', 'Designated']);
    const STORAGE_TYPES = Object.freeze(['Rack', 'Floor', 'Flexible']);
    const GENERAL = Object.freeze(['Normal', 'Fragile', 'High value']);
    function rackRule(zone, rack) {
        if (!zone)
            return 'Storage zone not found.';
        if (!rack)
            return 'Storage rack not found.';
        if (rack.assignedType && !TYPES.includes(rack.assignedType))
            return 'Invalid rack classification.';
        if (zone.zoneType === 'Designated') {
            if (!TYPES.includes(zone.assignedType))
                return 'Invalid designated zone classification.';
            if (rack.assignedType !== zone.assignedType)
                return `Rack ${rack.id} must use ${zone.assignedType} in ${zone.name}.`;
        } else if ((zone.zoneType || 'General') === 'General') {
            if (rack.assignedType && !GENERAL.includes(rack.assignedType))
                return `${rack.assignedType} racks require a mixed or designated zone.`;
        } else if (zone.zoneType !== 'Mixed')
            return 'Invalid zone classification.';
        return '';
    }
    function restriction(status, zone, rack) {
        const rule = rackRule(zone, rack);
        if (rule)
            return rule;
        if (!TYPES.includes(status))
            return 'Invalid goods classification.';
        if (zone.zoneType === 'Designated' && status !== zone.assignedType)
            return `Zone ${zone.name} only accepts ${zone.assignedType} goods.`;
        if ((zone.zoneType || 'General') === 'General' && !GENERAL.includes(status))
            return `${status} goods require a matching rack in a mixed or designated zone.`;
        if (zone.zoneType === 'Mixed' && !rack.assignedType && !GENERAL.includes(status))
            return `${status} goods require a specifically assigned rack in a mixed zone.`;
        if (rack.assignedType && status !== rack.assignedType)
            return `Rack ${rack.id} only accepts ${rack.assignedType} goods.`;
        return '';
    }
    function zoneMatches(zone, racks, filter) {
        if (filter === 'All')
            return true;
        if (ZONE_TYPES.includes(filter))
            return (zone.zoneType || 'General') === filter;
        // A populated zone matches when it has at least one compatible rack.
        // Empty zones still match their potential classification.
        if (!TYPES.includes(filter))
            return false;
        const inZone = racks.filter(r => r.zoneId === zone.id);
        if (inZone.length)
            return inZone.some(r => !restriction(filter, zone, r));
        return zone.zoneType === 'Designated' ? zone.assignedType === filter : zone.zoneType === 'Mixed' ? true : GENERAL.includes(filter);
    }
    function rackMatches(zone, rack, filter) {
        if (filter === 'All')
            return true;
        if (!zone)
            return false;
        if (ZONE_TYPES.includes(filter))
            return zoneMatches(zone, [], filter);
        return !restriction(filter, zone, rack);
    }
    return Object.freeze({
        TYPES,
        ZONE_TYPES,
        STORAGE_TYPES,
        GENERAL,
        rackRule,
        restriction,
        zoneMatches,
        rackMatches
    });
});
