export const catalog={sets:{SMP:'Sample Set',OPP:'Sample Promo'},cards:[
 ['Ember Courier','Ember Courier','SMP','014','100',['Standard'],null],
 ['Glasswing Pilot (Overnumbered)','Glasswing Pilot','SMP','102','100',['Foil overnumbered'],null],
 ['Glasswing Pilot (Signature)','Glasswing Pilot','SMP','102*','100',['Foil signature'],null],
 ['Lantern Fox','Lantern Fox','SMP','023','100',['Standard'],null],
 ['Lantern Fox','Lantern Fox','OPP','023','100',['Foil'],null]
]};
export const examples={
 plain:['Ember Courier\nSMP + 014/100',''],
 ambiguous:['Glasswing Pilot\nSMP + 102/100',''],
 signed:['Glasswing Pilot\nSMP + 102*/100',''],
 promo:['Lantern Fox\nSMP + 023/100','PROMO']
};
export const needs=[['Ember Courier',2],['Glasswing Pilot',1],['Lantern Fox',1]];
export const cardRow=c=>({name:c[0],set:c[2],number:c[3],finish:c[5][0]});
