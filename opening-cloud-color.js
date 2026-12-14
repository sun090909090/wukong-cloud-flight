// Palette for the title scene's painted sky and the clouds in front of it.
// Work in linear light so the shaded folds keep their blue-gray separation.
export const openingCloudColorGLSL=`
  vec3 openingCloudColor(vec3 color,float ivoryStrength){
    float luma=dot(color,vec3(.213,.715,.072));
    float shadow=1.-smoothstep(.09,.36,luma);
    vec3 slate=color*(1.08+.13*shadow)+vec3(.010,.019,.027)*shadow;
    vec3 ivory=luma*vec3(1.25,1.08,.89);
    float crest=smoothstep(.26,.78,luma);
    float gold=smoothstep(.015,.16,color.r-color.b);
    return mix(mix(slate,ivory,ivoryStrength*crest),color,gold);
  }
`;
